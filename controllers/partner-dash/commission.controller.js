import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { calculateCommissionData, isPartnerSubscriptionActive, isWithinTenure } from '../../utils/commissionCalculator.js';
import { Op } from 'sequelize';

const { Commission, User, Partner } = db;

const BONUS_THRESHOLDS = {
  Silver: { 500000: 5000, 1000000: 10000, 2500000: 15000, 5000000: 25000 },
  Gold: { 500000: 25000, 1000000: 50000, 2500000: 100000, 5000000: 200000 },
  Platinum: { 500000: 100000, 1000000: 200000, 2500000: 300000, 5000000: 500000 }
};

const checkAndApplyBonus = async (partner, paymentAmount) => {
  if (!partner.tier || !BONUS_THRESHOLDS[partner.tier]) return [];

  const tierThresholds = BONUS_THRESHOLDS[partner.tier];
  const achieved = new Set(partner.bonusMilestonesAchieved || []);
  const cumulative = Number(partner.cumulativeSales || 0) + Number(paymentAmount);

  const newBonuses = [];
  for (const [limit, bonus] of Object.entries(tierThresholds)) {
    if (cumulative >= limit && !achieved.has(limit)) {
      newBonuses.push({ amount: bonus, milestone: limit });
      achieved.add(limit);
    }
  }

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
      originalAmount: b.amount
    });
    created.push(commission);
  }

  return created;
};

export const calculateCommission = async (clientID, paymentAmount, couponCode = null) => {
  try {
    const client = await User.findByPk(clientID, {
      include: [{ model: Partner, as: 'Partner' }]
    });

    if (!client || !client.Partner) {
      return { commissions: [], message: 'No partner associated with client' };
    }
    if (!isPartnerSubscriptionActive(client.Partner)) {
      return { commissions: [], message: 'Partner subscription expired' };
    }

    await client.increment('paymentFrequency');
    await client.reload();
    const paymentNumber = client.paymentFrequency;
    const directPartner = client.Partner;

    
    let commissionData = calculateCommissionData(paymentAmount, paymentNumber, directPartner);
    let createdCommissions = [];

  
    if (couponCode) {
      const coupon = await db.DiscountCoupon.findOne({ where: { couponCode, isActive: true } });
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

    // save commissions
    for (const commission of commissionData.commissions) {
      const newCommission = await Commission.create({
        clientID,
        ...commission
      });
      createdCommissions.push(newCommission);
    }

    // ---- Bonus commissions ----
    const bonusCommissions = await checkAndApplyBonus(directPartner, paymentAmount);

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
    const { page = 1, limit = 10, status, search } = req.query;

    const offset = (page - 1) * limit;
    const whereClause = { partnerID: partnerId };

    if (status && status !== 'all') {
      whereClause.status = status;
    }

    const includeClause = [{
      model: User,
      as: 'Client',
      attributes: ['userID', 'userFullname', 'userName', 'userEmail'],
      where: search ? {
        [Op.or]: [
          { userFullname: { [Op.like]: `%${search}%` } },
          { userName: { [Op.like]: `%${search}%` } },
          { userEmail: { [Op.like]: `%${search}%` } }
        ]
      } : undefined
    }];

    const { count, rows: commissions } = await Commission.findAndCountAll({
      where: whereClause,
      include: includeClause,
      order: [['commissionDate', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    res.status(200).json({
      success: true,
      data: {
        commissions,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalRecords: count,
          limit: parseInt(limit)
        }
      }
    });

  } catch (error) {
    logger.error('Error fetching partner commissions:', {
      partnerId: req.partner?.partnerID,
      error: error.message,
      stack: error.stack
    });
    res.status(500).json({ success: false, message: 'Failed to fetch commissions' });
  }
};

export const updateCommissionStatus = async (commissionID, status, paymentDate = null) => {
  try {
    const updateData = { status };

    if (status === 'Approved' && paymentDate) {
      updateData.paymentDate = paymentDate;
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

