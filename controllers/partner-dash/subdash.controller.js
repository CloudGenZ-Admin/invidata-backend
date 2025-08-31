import crypto from 'crypto';
import short from 'short-uuid'; 
import env from '../../config/env.js';
import { generateOTP, hashOTP } from '../../utils/otp.js';
import { sendVerificationEmail , sendSubDistributorInvitationEmail } from '../../utils/sendEmail.js';
import { fn, col, literal } from 'sequelize';
import bcrypt from 'bcrypt';
import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { Op } from 'sequelize';

import { COMMISSION_RATES, SUB_DISTRIBUTOR_COMMISSION_RATES, BONUS_THRESHOLDS } from '../../utils/partnerRates.js'

const Partner = db.Partner;
const Invoice = db.Invoice;
const PartnerBonus = db.PartnerBonus;

const { User , DiscountCoupon } = db;

const TIER_RANK = {
  Silver: 1,
  Gold: 2,
  Platinum: 3
};



export const inviteSubDistributor = async (req, res) => {
  try {
    const parentPartner = req.partner;
    const { email } = req.body;

    if (TIER_RANK[parentPartner.tier] < TIER_RANK['Gold']) {
      return res.status(403).json({ message: 'Only Gold and Platinum partners can invite sub-distributors.' });
    }

    const existingPartner = await Partner.findOne({ where: { email } });

    if (existingPartner && existingPartner.status === 'Approved') {
      return res.status(409).json({ message: 'This email is already registered as a partner.' });
    }

    if (existingPartner && existingPartner.status === 'Invited') {
      return res.status(200).json({ message: `An invitation has already been sent to ${email}.` });
    }

    if (existingPartner && existingPartner.status === 'Independent') {
      return res.status(200).json({ message: `Now SubDistributer Is Independent ${email}.` });
    }

  
    let referralCode = parentPartner.referralCode;
    if (!referralCode) {
      referralCode = short().new().slice(0, 8).toUpperCase();
      parentPartner.referralCode = referralCode;
      await parentPartner.save();
    }


    
    const placeholderPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);

   const maxLength = 20;
   const prefix = '_INVITED_'; 
   const suffixLength = maxLength - prefix.length; 

    const uniquePlaceholder = `${prefix}${short.generate().slice(0, suffixLength)}`;

    await Partner.create({
      email,
      password: placeholderPassword,
      fullName:uniquePlaceholder,
      userName: uniquePlaceholder,
      mobileNumber: uniquePlaceholder,
      tier: null,
      parentPartnerID: parentPartner.partnerID,
      referralCode: null,
      status: 'Invited',
      isEmailVerified: false,
      isMobileVerified: false
    });

    const inviteUrl = `${env.FRONTEND_URL}/partner/signup?email=${encodeURIComponent(email)}&referral_code=${referralCode}`;
     await sendSubDistributorInvitationEmail(email, parentPartner.fullName, inviteUrl);

    logger.info(`Referral invitation sent to ${email} by Partner ID: ${parentPartner.partnerID}`);

    return res.status(200).json({ message: `An invitation has been sent to ${email}.` });

  } catch (error) {
    logger.error('Error in inviting sub-distributor:', error);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const registerSubDistributor = async (req, res) => {
  try {
    const { fullName, userName, mobileNumber, password, email, referralCode } = req.body;

    if (!referralCode) {
      return res.status(400).json({ message: 'Referral code is required.' });
    }

    const parentPartner = await Partner.findOne({ where: { referralCode, status: 'Approved' } });

    if (!parentPartner) {
      return res.status(400).json({ message: 'Invalid referral code.' });
    }

    const invited = await Partner.findOne({
      where: {
        email,
        parentPartnerID: parentPartner.partnerID,
        status: 'Invited',
      },
    });

    if (!invited) {
      return res.status(400).json({ message: 'No invitation found for this email.' });
    }

    
    if (await Partner.findOne({ where: { userName, email: { [Op.ne]: email } } })) {
      return res.status(409).json({ message: 'Username already exists.' });
    }
    
    // Handle optional mobile number with duplicate checking
    let finalMobileNumber = mobileNumber;
    let isMobileVerified = true; // Default to true for no mobile
    
    if (mobileNumber && mobileNumber.trim()) {
      // Only check for duplicates if mobile number is provided
      const existingPartner = await Partner.findOne({ 
        where: { 
          mobileNumber: mobileNumber.trim(), 
          email: { [Op.ne]: email } 
        } 
      });
      
      if (existingPartner) {
        return res.status(409).json({ message: 'Mobile number already exists.' });
      }
      
      finalMobileNumber = mobileNumber.trim();
      isMobileVerified = false; // Set to false when mobile is provided
    } else {
      // Clear mobile number if empty string or null is provided
      finalMobileNumber = null;
      isMobileVerified = true; // Set to true when no mobile
    }

    const hashed = await bcrypt.hash(password, 12);
    const otp = generateOTP();
    const hashedOtp = hashOTP(otp);

    // Generate referral code for the sub-distributor
    const code = short().new().slice(0, 8).toUpperCase();

    await invited.update({
      fullName,
      userName,
      mobileNumber: finalMobileNumber,
      password: hashed,
      status: "Pending",
      emailOtp: hashedOtp,
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      isMobileVerified,
      referralCode: code,
    });

    await sendVerificationEmail(email, otp);

    logger.info(`Sub-distributor registered: ${email} under partner ${parentPartner.partnerID}`);
    return res.status(201).json({ message: 'Sub-distributor registered. OTP sent for verification.' });
  } catch (err) {
    logger.error('Sub-distributor registration failed:', err);
    return res.status(500).json({ message: 'Could not register sub-distributor.' });
  }
};


export const deleteSubDistributor = async (req, res) => {
  const parentPartner = req.partner;
  const { subDistributorId } = req.params;

  try {
  
    if (parentPartner.tier === 'Silver') {
      return res.status(403).json({ message: 'Your account tier does not permit this action.' });
    }

    const subDistributor = await Partner.findOne({
      where: {
        partnerID: subDistributorId,
        parentPartnerID: parentPartner.partnerID
      }
    });

    if (!subDistributor) {
      return res.status(404).json({ message: 'Sub-distributor not found or you do not have permission to manage them.' });
    }

    
    subDistributor.parentPartnerID = null;
    subDistributor.status = 'Independent'; 

    await subDistributor.save();

    logger.info(`Partner ${parentPartner.partnerID} unlinked sub-distributor ${subDistributorId}`);
    return res.status(200).json({ message: 'Partner has been unlinked and is now independent.' });

  } catch (err) {
    logger.error(`Error unlinking sub-distributor ${subDistributorId} by parent ${parentPartner.partnerID}:`, err);
    res.status(500).json({ message: 'Failed to unlink partner.' });
  }
};



export const listSubDistributors = async (req, res) => {
  try {
    const parentPartnerId = req.partner.partnerID;

    const subDistributors = await Partner.findAll({
      where: { parentPartnerID: parentPartnerId },
     attributes: [
  'partnerID',
  'fullName',
  'userName',
  'email',
  'mobileNumber',
  'tier',
  'status',
  'createdAt',
  [fn('COUNT', col('ReferredUsers.userID')), 'totalClients'],
  [
    fn('SUM', literal(`CASE WHEN ReferredUsers.registrationStatus = 'Completed' THEN 1 ELSE 0 END`)),
    'completedClients'
  ],
  [
    fn('SUM', literal(`CASE WHEN ReferredUsers.registrationStatus != 'Completed' THEN 1 ELSE 0 END`)),
    'incompleteClients'
  ]
],
      include: [
  {
    model: User,
    as: 'ReferredUsers',
    attributes: [],
    required: false
  }
],
      group: ['Partner.partnerID'],
      order: [['createdAt', 'DESC']]
    });

    return res.status(200).json({
      count: subDistributors.length,
      subDistributors
    });

  } catch (error) {
    logger.error(`Error listing sub-distributors for partner ${req.partner.partnerID}:`, error);
    return res.status(500).json({ message: 'Failed to retrieve sub-distributors.' });
  }
};


export const getDashboardData = async (req, res) => {
    const partnerId = req.partner.partnerID;
    const partnerTier = req.partner.tierID;

    try {
       
        const totalSalesResult = await Invoice.findOne({
            attributes: [
                [db.sequelize.fn('SUM', db.sequelize.col('amount')), 'totalRevenue']
            ],
            where: { partnerID: partnerId },
            raw: true
        });
        const cumulativeSales = parseFloat(totalSalesResult.totalRevenue) || 0;


        const awardedBonuses = await PartnerBonus.findAll({ where: { partnerID: partnerId } });
        const awardedThresholds = awardedBonuses.map(b => b.bonusThreshold);

        const potentialBonuses = BONUS_THRESHOLDS.filter(b => b.tier === partnerTier);

        for (const bonus of potentialBonuses) {
            if (cumulativeSales >= bonus.sales && !awardedThresholds.includes(bonus.sales)) {
                await PartnerBonus.create({
                    partnerID: partnerId,
                    bonusThreshold: bonus.sales,
                    bonusAmount: bonus.bonus
                });
                logger.info(`Awarded bonus of ${bonus.bonus} to partner ${partnerId} for reaching ${bonus.sales} sales.`);
                awardedThresholds.push(bonus.sales); // Update for current request
            }
        }
        const finalAwardedBonuses = await PartnerBonus.findAll({ where: { partnerID: partnerId } });


     
        const directCommissionResult = await Invoice.findAll({
            attributes: [
                'invoiceType',
                [db.sequelize.fn('SUM', db.sequelize.col('amount')), 'totalAmount']
            ],
            where: { partnerID: partnerId },
            group: ['invoiceType'],
            raw: true
        });

        const directCommissions = { firstInvoice: 0, renewal: 0, total: 0 };
        const rates = COMMISSION_RATES[partnerTier];

        directCommissionResult.forEach(item => {
            const amount = parseFloat(item.totalAmount);
            if (item.invoiceType === 'FirstInvoice') {
                directCommissions.firstInvoice = amount * rates.firstInvoice;
            } else {
                directCommissions.renewal = amount * rates.renewal;
            }
        });
        directCommissions.total = directCommissions.firstInvoice + directCommissions.renewal;

       
        let subDistributorCommission = 0;
        const subDistributorRate = SUB_DISTRIBUTOR_COMMISSION_RATES[partnerTier] || 0;

        if (subDistributorRate > 0) {
            const subDistributors = await Partner.findAll({
                where: { parentPartnerID: partnerId, status: 'Approved' },
                attributes: ['partnerID']
            });
            const subDistributorIds = subDistributors.map(p => p.partnerID);

            if (subDistributorIds.length > 0) {
                const subDistributorSalesResult = await Invoice.findOne({
                    attributes: [
                        [db.sequelize.fn('SUM', db.sequelize.col('amount')), 'totalSubRevenue']
                    ],
                    where: { partnerID: { [Op.in]: subDistributorIds } },
                    raw: true
                });
                const totalSubRevenue = parseFloat(subDistributorSalesResult.totalSubRevenue) || 0;
                subDistributorCommission = totalSubRevenue * subDistributorRate;
            }
        }

       
        const dashboardData = {
            summary: {
                tier: ['Silver', 'Gold', 'Platinum'][partnerTier - 1],
                
                
                cumulativeSales: cumulativeSales,

               
                totalCommissionEarned: directCommissions.total + subDistributorCommission,
            },

            sales: {
                cumulativeSales,
            },

          
            bonuses: {
                awarded: finalAwardedBonuses,

                
                totalBonusAmount: finalAwardedBonuses.reduce((sum, b) => sum + parseFloat(b.bonusAmount), 0)
            },

            commissions: {

            directCommission: {
                details: {
                    firstInvoiceCommission: directCommissions.firstInvoice,
                    renewalCommission: directCommissions.renewal,
                },
                total: directCommissions.total
            },
            subDistributorCommission: {
                rate: subDistributorRate * 100,
                total: subDistributorCommission
            },
            grandTotal: directCommissions.total + subDistributorCommission
        }
    };

    return res.status(200).json(dashboardData);

} catch (err) {
    logger.error(`Error fetching dashboard for partner ${partnerId}:`, err);
    res.status(500).json({ message: 'Failed to retrieve dashboard data.' });
}
};



export const listSubDistributorsWithSales = async (req, res) => {
    const parentPartnerId = req.partner.partnerID;

    try {
        const subDistributors = await Partner.findAll({
            where: { parentPartnerID: parentPartnerId },
            attributes: ['partnerID', 'userName', 'fullName', 'email', 'tierID', 'status'],
            order: [['createdAt', 'DESC']],
            raw: true
        });

        const partnerIDs = subDistributors.map(p => p.partnerID);

       
        const sales = await Invoice.findAll({
            attributes: [
                'partnerID',
                [db.sequelize.fn('SUM', db.sequelize.col('amount')), 'totalSales']
            ],
            where: { partnerID: { [Op.in]: partnerIDs } },
            group: ['partnerID'],
            raw: true
        });

        const salesMap = {};
        sales.forEach(s => {
            salesMap[s.partnerID] = parseFloat(s.totalSales || 0);
        });

        const enrichedSubDistributors = subDistributors.map(sd => ({
            ...sd,
            totalSales: salesMap[sd.partnerID] || 0
        }));

        return res.status(200).json({
            count: enrichedSubDistributors.length,
            subDistributors: enrichedSubDistributors
        });

    } catch (err) {
        logger.error(`Error fetching sub-distributor sales:`, err);
        res.status(500).json({ message: 'Failed to retrieve sub-distributor sales.' });
    }
};

// Coupons 

export const createCoupon = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
 
    const validatedData = req.body;
    const { partnerID } = req.partner;

   
    const newCoupon = await DiscountCoupon.create({
      ...validatedData,
      applicableTo: 'Client',
      creatorID: partnerID,
      creatorType: 'Partner',
    }, { transaction: t });

    await t.commit();
    logger.info(`Coupon '${newCoupon.couponCode}' created by Partner (ID: ${partnerID})`);
    res.status(201).json({ message: 'Coupon for your clients created successfully.', coupon: newCoupon });
  } catch (error) {
    await t.rollback();
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ message: 'This coupon code already exists.' });
    }
    logger.error(`Error creating coupon by Partner (ID: ${req.partner?.partnerID}):`, error);
    res.status(500).json({ message: 'An internal server error occurred while creating the coupon.' });
  }
};


export const getMyCoupons = async (req, res) => {
  try {
    const { partnerID } = req.partner;
    const coupons = await DiscountCoupon.findAll({
      where: {
        creatorID: partnerID,
        creatorType: 'Partner',
      },
      order: [['createdAt', 'DESC']],
    });
    res.status(200).json(coupons);
  } catch (error)
  {
    logger.error(`Error fetching coupons for Partner (ID: ${req.partner?.partnerID}):`, error);
    res.status(500).json({ message: 'An internal server error occurred while fetching your coupons.' });
  }
};

export const deleteMyCoupon = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    const { id } = req.params; 
    const { partnerID } = req.partner;

    const result = await DiscountCoupon.destroy({
      where: {
        couponID: id,
        creatorID: partnerID, 
        creatorType: 'Partner',
      },
      transaction: t,
    });

    if (result === 0) {
      await t.rollback();
      return res.status(404).json({ message: 'Coupon not found or you do not have permission to delete it.' });
    }

    await t.commit();
    logger.info(`Coupon ID ${id} deleted by Partner (ID: ${partnerID})`);
    res.status(200).json({ message: 'Coupon deleted successfully.' });
  } catch (error) {
    await t.rollback();
    logger.error(`Error deleting coupon ${id} by partner ${req.partner?.partnerID}:`, error);
    res.status(500).json({ message: 'An internal server error occurred while deleting the coupon.' });
  }
};