import bcrypt from 'bcrypt';
import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { Op } from 'sequelize';

import { COMMISSION_RATES, SUB_DISTRIBUTOR_COMMISSION_RATES, BONUS_THRESHOLDS } from '../../utils/partnerRates.js'

const Partner = db.Partner;
const Invoice = db.Invoice;
const PartnerBonus = db.PartnerBonus;



// Tier Level constants for readability and easy maintenance
const TIER_LEVELS = {
    SILVER: 1,
    GOLD: 2,
    PLATINUM: 3,
};


// --- RECURSIVE HELPER FUNCTION for CASCADING DEMOTION ---

async function demoteChildrenRecursively(parentPartnerId, newTierId, transaction) {
    const children = await Partner.findAll({
        where: { parentPartnerID: parentPartnerId },
        transaction
    });

    if (!children || children.length === 0) {
        return;
    }

    for (const child of children) {
        if (child.tierID > newTierId) {
            const oldTier = child.tierID;
            child.tierID = newTierId;
            await child.save({ transaction });
            logger.info(`Cascading demotion: Partner ${child.partnerID} demoted from tier ${oldTier} to ${newTierId}.`);
            await demoteChildrenRecursively(child.partnerID, newTierId, transaction);
        }
    }
}

/**
 * @desc    Create a new sub-distributor (parent sets password)
 * @route   POST /api/partners/partner-dash/sub-distributors
 * @access  Private (Gold and Platinum Partners only)
 */
export const createSubDistributor = async (req, res) => {
    const parentPartner = req.partner;

    try {
        // Permission check based on tierID
        if (parentPartner.tierID < TIER_LEVELS.GOLD) {
            return res.status(403).json({ message: 'Only Gold and Platinum partners can create sub-distributors.' });
        }

        const { userName, fullName, mobileNumber, email, password, tierID } = req.body;

        // Business logic for tier assignment
        if (parentPartner.tierID === TIER_LEVELS.GOLD && tierID > TIER_LEVELS.GOLD) {
            return res.status(403).json({ message: 'Gold partners can only create Gold or Silver sub-distributors.' });
        }

        // Uniqueness check
        if (await Partner.findOne({ where: { [Op.or]: [{ email }, { mobileNumber }, { userName }] } })) {
            return res.status(409).json({ message: 'A partner with the same email, mobile, or username already exists.' });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const newSubDistributor = await Partner.create({
            userName,
            fullName,
            mobileNumber,
            email,
            password: hashedPassword,
            parentPartnerID: parentPartner.partnerID,
            tierID,
            status: 'Pending',
            isEmailVerified: false,
            isMobileVerified: false,
        });

        logger.info(`Partner ${parentPartner.partnerID} created sub-distributor ${newSubDistributor.partnerID}.`);

        return res.status(201).json({
            message: `Sub-distributor ${fullName} created successfully. They can now log in to complete their verification.`,
            partner: {
                partnerID: newSubDistributor.partnerID,
                userName: newSubDistributor.userName,
                email: newSubDistributor.email,
                tierID: newSubDistributor.tierID,
            }
        });

    } catch (err) {
        logger.error(`Error creating sub-distributor for parent ${parentPartner.partnerID}:`, err);
        res.status(500).json({ message: 'Failed to create sub-distributor.' });
    }
};

/**
 * @desc    List all sub-distributors with pagination.
 * @route   GET /api/partners/partner-dash/sub-distributors
 * @access  Private
 */
export const listSubDistributors = async (req, res) => {
    const parentPartnerId = req.partner.partnerID;

    // Pagination logic
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const offset = (page - 1) * limit;

    try {
        const { count, rows } = await Partner.findAndCountAll({
            where: { parentPartnerID: parentPartnerId },
            attributes: ['partnerID', 'userName', 'fullName', 'email', 'mobileNumber', 'tierID', 'status', 'createdAt'],
            order: [['createdAt', 'DESC']],
            limit,
            offset
        });

        return res.status(200).json({
            totalItems: count,
            totalPages: Math.ceil(count / limit),
            currentPage: page,
            subDistributors: rows
        });

    } catch (err) {
        logger.error(`Error listing sub-distributors for parent ${parentPartnerId}:`, err);
        res.status(500).json({ message: 'Failed to retrieve sub-distributors.' });
    }
};

/**
 * @desc    Update a sub-distributor with cascading demotion.
 * @route   PUT /api/partners/partner-dash/sub-distributors/:subDistributorId
 * @access  Private (Gold and Platinum Partners only)
 */
export const updateSubDistributor = async (req, res) => {

    const parentPartner = req.partner;
    const { subDistributorId } = req.params;
    const { tierID, status } = req.body;

    const t = await db.sequelize.transaction();

    try {
        if (parentPartner.tierID < TIER_LEVELS.GOLD) {
            await t.rollback();
            return res.status(403).json({ message: 'Your tier does not permit managing sub-distributors.' });
        }

        const subDistributor = await Partner.findOne({
            where: { partnerID: subDistributorId, parentPartnerID: parentPartner.partnerID },
            transaction: t
        });

        if (!subDistributor) {
            await t.rollback();
            return res.status(404).json({ message: 'Sub-distributor not found or you do not have permission.' });
        }

        let wasDemoted = false;
        const oldTierID = subDistributor.tierID;

        if (tierID !== undefined) {
            if (tierID > parentPartner.tierID) {
                await t.rollback();
                return res.status(403).json({ message: 'Cannot promote a sub-distributor to a tier higher than your own.' });
            }
            if (tierID < oldTierID) {
                wasDemoted = true;
            }
            subDistributor.tierID = tierID;
        }

        if (status) {
            subDistributor.status = status;
        }

        await subDistributor.save({ transaction: t });

        if (wasDemoted) {
            logger.info(`Partner ${subDistributorId} was demoted from ${oldTierID} to ${tierID}. Starting cascading check.`);
            await demoteChildrenRecursively(subDistributor.partnerID, subDistributor.tierID, t);
        }

        await t.commit();
        logger.info(`Partner ${parentPartner.partnerID} updated sub-distributor ${subDistributorId}`);
        return res.status(200).json({ message: 'Sub-distributor updated successfully.' });

    } catch (err) {
        await t.rollback();
        logger.error(`Error updating sub-distributor ${subDistributorId}:`, err);
        res.status(500).json({ message: 'Failed to update sub-distributor.' });
    }
};

/**
 * @desc    Deactivate (soft delete) a sub-distributor.
 * @route   DELETE /api/partners/sub-distributors/:subDistributorId
 * @access  Private (Gold and Platinum Partners only)
 */
export const deleteSubDistributor = async (req, res) => {
    const parentPartner = req.partner;
    const { subDistributorId } = req.params;

    try {
        if (parentPartner.tierID < TIER_LEVELS.GOLD) {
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

        subDistributor.status = 'Deactivated';
        await subDistributor.save();
        logger.info(`Partner ${parentPartner.partnerID} deactivated sub-distributor ${subDistributorId}`);
        return res.status(200).json({ message: 'Sub-distributor has been deactivated.' });

    } catch (err) {
        logger.error(`Error deactivating sub-distributor ${subDistributorId} by parent ${parentPartner.partnerID}:`, err);
        res.status(500).json({ message: 'Failed to deactivate sub-distributor.' });
    }
};


// Sales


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


/**
 * @desc    Get complete dashboard data for a partner (Sales, Bonus, Commission)
 * @route   GET /api/partners/partner-dash/dashboard
 * @access  Private (Logged in Partner)
 */

// Provieds dashboard data for a partner including sales, bonuses, and commissions
// This function calculates cumulative sales, awarded bonuses, direct commissions, and sub-distributor commissions.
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

