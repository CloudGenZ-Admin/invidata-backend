import crypto from 'crypto';
import short from 'short-uuid'; 
import env from '../../config/env.js';
import { generateOTP, hashOTP } from '../../utils/otp.js';
import { sendVerificationEmail , sendSubDistributorInvitationEmail } from '../../utils/sendEmail.js';

import bcrypt from 'bcrypt';
import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { Op } from 'sequelize';

import { COMMISSION_RATES, SUB_DISTRIBUTOR_COMMISSION_RATES, BONUS_THRESHOLDS } from '../../utils/partnerRates.js'

const Partner = db.Partner;
const Invoice = db.Invoice;
const PartnerBonus = db.PartnerBonus;



// Tier Level constants for readability and easy maintenance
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

    // Generate referral code if needed
    let referralCode = parentPartner.referralCode;
    if (!referralCode) {
      referralCode = short().new().slice(0, 8).toUpperCase();
      parentPartner.referralCode = referralCode;
      await parentPartner.save();
    }


    // Placeholder password & data
    const placeholderPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);

   const maxLength = 20;
   const prefix = '_INVITED_'; // 9 characters
   const suffixLength = maxLength - prefix.length; // 11 characters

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

    const inviteUrl = `${env.FRONTEND_URL}/register-partner?email=${encodeURIComponent(email)}&referral_code=${referralCode}`;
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
    const { fullName, userName, mobileNumber, password, email, tier, referralCode } = req.body;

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
        status: 'Invited'
      }
    });

    if (!invited) {
      return res.status(400).json({ message: 'No invitation found for this email.' });
    }

    // Tier check
    if (TIER_RANK[parentPartner.tier] <TIER_RANK[tier]) {
      return res.status(403).json({ message: `${parentPartner.tier} partners cannot invite ${tier} partners.` });
    }

    // Uniqueness checks
    if (await Partner.findOne({ where: { userName, email: { [Op.ne]: email } } })) {
      return res.status(409).json({ message: 'Username already exists.' });
    }
    if (await Partner.findOne({ where: { mobileNumber, email: { [Op.ne]: email } } })) {
      return res.status(409).json({ message: 'Mobile number already exists.' });
    }

    const hashed = await bcrypt.hash(password, 12);
    const otp = generateOTP();
    const hashedOtp = hashOTP(otp);

    await invited.update({
      fullName,
      userName,
      mobileNumber,
      password: hashed,
      tier,
      status: 'Pending',
      otp: hashedOtp,
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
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
    // Only Gold and Platinum partners can unlink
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
      where: {
        parentPartnerID: parentPartnerId
      },
      attributes: [
        'partnerID',
        'fullName',
        'userName',
        'email',
        'mobileNumber',
        'tier',
        'status',
        'createdAt'
      ],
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

        // Get total sales per sub-distributor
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



export const getDashboardData = async (req, res) => {
    const partnerId = req.partner.partnerID;
    const partnerTier = req.partner.tierID;

    try {
        // ---  Calculate Cumulative Sales (Actual Revenue) ---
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


        // ---  Calculate Direct Commission ---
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

        // ---  Calculate Sub-Distributor Commission ---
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

        // ---  final response ---
        const dashboardData = {
            summary: {
                tier: ['Silver', 'Gold', 'Platinum'][partnerTier - 1],
                
                // Total partner sales
                cumulativeSales: cumulativeSales,

                // Direct + sub-distributor commission
                totalCommissionEarned: directCommissions.total + subDistributorCommission,
            },

            sales: {
                cumulativeSales,
            },

            //  Bonus history table
            bonuses: {
                awarded: finalAwardedBonuses,

                // Sum of all awarded bonuses
                totalBonusAmount: finalAwardedBonuses.reduce((sum, b) => sum + parseFloat(b.bonusAmount), 0)
            },

            // Direct Commission = khud ke clients se
            // Sub-distributor = apne under ke approved partners ke sales pe
            // Grand total = dono mila ke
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



// export const updateSubDistributor = async (req, res) => {
    
//     const parentPartner = req.partner;
//     const { subDistributorId } = req.params;
   
//     const { tierID, status } = req.body;

  
//     const t = await db.sequelize.transaction();

//     try {
        
//         if (parentPartner.tierID <= TIER_LEVELS.SILVER) {
//             await t.rollback();
//             return res.status(403).json({ message: 'Your tier does not permit managing sub-distributors.' });
//         }

//         // -Find the Sub-Distributor ---
//         // Ensure the partner being updated is a direct child of the requester.
//         const subDistributor = await Partner.findOne({
//             where: {
//                 partnerID: subDistributorId,
//                 parentPartnerID: parentPartner.partnerID 
//             },
//             transaction: t
//         });

//         if (!subDistributor) {
//             await t.rollback();
//             return res.status(404).json({ message: 'Sub-distributor not found or you do not have permission to manage them.' });
//         }

//         const oldTierID = subDistributor.tierID; 

//         // Update Tier 
//         if (tierID !== undefined) {
           
//             if (tierID > parentPartner.tierID) {
//                 await t.rollback();
//                 return res.status(403).json({ message: 'You cannot assign a tier higher than your own.' });
//             }
//             subDistributor.tierID = tierID;
//         }

       
//         if (status) {
//             subDistributor.status = status;
//         }

//         await subDistributor.save({ transaction: t });
       

//         await t.commit();

//         logger.info(`Partner ${parentPartner.partnerID} updated sub-distributor ${subDistributorId}. Tier changed from ${oldTierID} to ${subDistributor.tierID}.`);
        
//         return res.status(200).json({
//             message: 'Sub-distributor updated successfully.',
//             data: subDistributor 
//         });

//     } catch (err) {
//         await t.rollback();
//         logger.error(`Error updating sub-distributor ${subDistributorId} by partner ${parentPartner.partnerID}:`, err);
//         res.status(500).json({ message: 'Server error: Failed to update sub-distributor.' });
//     }
// };
