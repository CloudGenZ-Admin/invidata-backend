import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { calculateCommissionData, isPartnerSubscriptionActive, isWithinTenure } from '../../utils/commissionCalculator.js';
import { Op } from 'sequelize';

const { Commission, User, Partner } = db;
const DiscountCoupon = db.DiscountCoupon;


const BONUS_THRESHOLDS = {
  Silver: { 500000: 5000, 1000000: 10000, 2500000: 15000, 5000000: 25000 },
  Gold: { 500000: 25000, 1000000: 50000, 2500000: 100000, 5000000: 200000 },
  Platinum: { 500000: 100000, 1000000: 200000, 2500000: 300000, 5000000: 500000 }
};

export const checkAndApplyBonus = async (partner, paymentAmount) => {
  try {
    if (!partner.tier || !BONUS_THRESHOLDS[partner.tier]) {
      logger.warn('Bonus check skipped: Partner tier not found in bonus thresholds.', { partnerID: partner.partnerID, tier: partner.tier });
      return [];
    }

    const tierThresholds = BONUS_THRESHOLDS[partner.tier];
    // Keep achieved milestones as strings to match database storage
    const achieved = new Set(partner.bonusMilestonesAchieved || []);
    const cumulative = Number(partner.cumulativeSales || 0) + Number(paymentAmount);

    logger.info('Checking for bonuses', { 
      partnerID: partner.partnerID, 
      oldCumulative: partner.cumulativeSales, 
      paymentAmount, 
      newCumulative: cumulative, 
      achievedMilestones: Array.from(achieved) 
    });

    const newBonuses = [];
    for (const [limitStr, bonus] of Object.entries(tierThresholds)) {
      const limit = Number(limitStr);
      logger.info(`Checking milestone: ${limit}`, { cumulative, achieved: achieved.has(limitStr) });
      if (cumulative >= limit && !achieved.has(limitStr)) {
        logger.info(`New bonus milestone achieved!`, { partnerID: partner.partnerID, limit, bonus });
        newBonuses.push({ amount: bonus, milestone: limitStr });
        achieved.add(limitStr);
      }
    }

    // Always update cumulative sales, even if no new bonus is awarded
    await partner.update({
      cumulativeSales: cumulative,
      bonusMilestonesAchieved: Array.from(achieved)
    });

    const created = [];
    for (const b of newBonuses) {
      const commission = await Commission.create({
        clientID: null,
        partnerID: partner.partnerID,
        percentage: 0,
        amount: b.amount,
        commissionDate: new Date(),
        status: 'Pending',
        invoiceType: 'Bonus',
        originalAmount: b.amount,
        notes: { milestone: b.milestone }
      });
      created.push(commission);
    }

    if (created.length > 0) {
      logger.info(`${created.length} bonus commission(s) created.`, { partnerID: partner.partnerID });
    }

    return created;
  } catch (error) {
    logger.error('Error in checkAndApplyBonus:', error);
    return [];
  }
};

export const calculateCommission = async (clientID, paymentAmount, couponCode = null, event) => {
  try {
    logger.info('Starting commission calculation process', { clientID, paymentAmount });

    const client = await User.findByPk(clientID, {
      include: [{ model: Partner, as: 'Partner' }]
    });

    if (!client || !client.Partner) {
      logger.warn('Commission calculation stopped: No partner associated with client.', { clientID });
      return { commissions: [], message: 'No partner associated with client' };
    }

    const directPartner = client.Partner;


    if (!isPartnerSubscriptionActive(directPartner)) {
      logger.warn('Commission calculation stopped: Partner subscription is not active.', { partnerID: directPartner.partnerID });
      return { commissions: [], message: 'Partner subscription expired' };
    }

    let paymentNumber = client.paymentFrequency || 0;
    const payment_type = event?.data?.payment_type;

    if (payment_type == "AUTH") {
      if (client.paymentFrequency == 0) {
        paymentNumber = 1;
        await client.update({ paymentFrequency: 1 });
      }
    } else if (payment_type === "RECURRING") {
      // const startDate = new Date(client.subscriptionExpiryDate);
      // const approxStartYear = startDate.getFullYear() - (client.paymentFrequency || 0);
      // const yearsPassed = new Date().getFullYear() - approxStartYear;
      paymentNumber += 1;
      await client.update({ paymentFrequency: paymentNumber });
    }

    logger.info("Calculated paymentNumber (year-based)", {
      clientID,
      payment_type,
      paymentNumber,
    });

    let parentPartner = null;
    if (directPartner.parentPartnerID) {
      parentPartner = await Partner.findByPk(directPartner.parentPartnerID);
    }


    const commissionData = await calculateCommissionData(
      paymentAmount,
      paymentNumber,
      directPartner,
      parentPartner
    );

    let createdCommissions = [];


    if (couponCode) {
      const coupon = await DiscountCoupon.findOne({ where: { couponCode, isActive: true } });
      if (coupon) {
        let discountAmount = 0;
        if (coupon.discountType === 'Percentage') {
          discountAmount = (paymentAmount * Number(coupon.discountValue)) / 100;
        } else {
          discountAmount = Number(coupon.discountValue);
        }

        if (coupon.creatorType === 'Partner') {
          const couponCreatorPartner = await Partner.findByPk(coupon.creatorID);
          if (couponCreatorPartner) {
            commissionData.commissions = commissionData.commissions.map(c => {
              if (c.partnerID === couponCreatorPartner.partnerID) {
                const newAmount = Math.max(0, c.amount - discountAmount);
                return { ...c, amount: newAmount, originalAmount: c.originalAmount };
              }
              return c;
            });
          }
        }
      }
    }

    //  Save all calculated commissions to DB
    for (const commission of commissionData.commissions) {
      const newCommission = await Commission.create({
        clientID,
        ...commission
      });
      createdCommissions.push(newCommission);
    }

    let bonusCommissions = [];
  
    if (parentPartner) {
      logger.info('Checking for parent partner bonuses.', { parentPartnerID: parentPartner.partnerID });
      bonusCommissions = await checkAndApplyBonus(parentPartner, paymentAmount);
    } else {
      logger.info('Checking for direct partner bonuses.', { partnerID: directPartner.partnerID });
      bonusCommissions = await checkAndApplyBonus(directPartner, paymentAmount);
    }

    logger.info('Commission calculation successful.', { created: createdCommissions.length, bonuses: bonusCommissions.length });

    return {
      commissions: [...createdCommissions, ...bonusCommissions],
      message: `${createdCommissions.length + bonusCommissions.length} commission(s) created successfully`
    };

  } catch (error) {
    logger.error('Error calculating commission:', error);
    throw error;
  }
};

export const validatePartnerEligibility = async (partnerID) => {
  try {
    const partner = await Partner.findByPk(partnerID);
    if (!partner) {
      return { eligible: false, reason: 'Partner not found' };
    }

    if (!isPartnerSubscriptionActive(partner)) {
      return { eligible: false, reason: 'Partner subscription expired' };
    }

    if (!isWithinTenure(partner)) {
      return { eligible: false, reason: `Partner tenure expired for tier ${partner.tier}` };
    }

    if (!partner.tier) {
      return { eligible: false, reason: 'Partner tier not set' };
    }

    return { eligible: true, partner };

  } catch (error) {
    logger.error('Error validating partner eligibility:', error);
    return { eligible: false, reason: 'Validation error' };
  }
};


export const getPartnerCommissions = async (req, res) => {
  try {
    const partnerId = req.partner.partnerID;

  
    const commissions = await Commission.findAll({
      where: { partnerID: partnerId },
      include: [{
        model: User,
        as: 'Client',
        attributes: ['userID', 'userFullname', 'userName', 'userEmail'],
        required: false // Include Manual/Bonus commissions with null clientID
      }],
      order: [['commissionDate', 'DESC']]
    });

    // Separate into pending and approved
    const pendingCommissions = commissions.filter(c => 
      c.status === 'Pending' || c.status === 'Pending Review'
    );
    const approvedCommissions = commissions.filter(c => 
      c.status === 'Approved' || c.status === 'Paid'
    );

    res.status(200).json({
      success: true,
      data: {
        pendingCommissions,
        approvedCommissions
      },
      total: commissions.length
    });
  } catch (error) {
    console.error('Error fetching partner commissions:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch commissions',
      error: error.message
    });
  }
};

export const updateCommissionStatus = async (commissionID, status, paymentDate = null) => {
  try {
    const updateData = { status };

    if (status === 'Approved' && paymentDate) {
      updateData.paymentDate = paymentDate || new Date();
    }

    const commission = await Commission.findByPk(commissionID);
    if (!commission) throw new Error('Commission not found');

    await commission.update(updateData);
    return commission;

  } catch (error) {
    logger.error('Error updating commission status:', error);
    throw error;
  }
};


export const submitCommissionReceipt = async (commissionID, partnerID) => {
  try {
    const commission = await Commission.findOne({
      where: { commissionID, partnerID, status: 'Pending' }
    });

    if (!commission) {
      throw new Error('Commission not found or not in pending status');
    }

    await commission.update({
      status: 'Pending Review',
      receiptSubmitted: true,
      receiptSubmissionDate: new Date()
    });

    return commission;

  } catch (error) {
    logger.error('Error submitting commission receipt:', error);
    throw error;
  }
};

export const submitReceipt = async (req, res) => {
  try {
    const partnerId = req.partner.partnerID;
    const { commissionId } = req.params;

    const commission = await submitCommissionReceipt(commissionId, partnerId);

    res.status(200).json({
      success: true,
      message: 'Receipt submitted successfully. Commission status updated to Pending Review.',
      data: commission
    });

  } catch (error) {
    logger.error('Error submitting commission receipt:', {
      partnerId: req.partner?.partnerID,
      commissionId: req.params.commissionId,
      error: error.message,
      stack: error.stack
    });
    res.status(400).json({ success: false, message: error.message || 'Failed to submit receipt' });
  }
};