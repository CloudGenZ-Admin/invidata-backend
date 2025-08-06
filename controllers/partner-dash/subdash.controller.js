// import fs from 'fs'
import bcrypt from 'bcrypt';
import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { Op } from 'sequelize';
const Partner = db.Partner;
const { User } = db;


// Tier Level constants for readability and easy maintenance
const TIER_LEVELS = {
    SILVER: 1,
    GOLD: 2,
    PLATINUM: 3,
};

/**
 * @desc    Create a new sub-distributor (parent sets password)
 * @route   POST /api/partners/sub-distributors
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
 * @route   GET /api/partners/sub-distributors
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
 * @route   PUT /api/partners/sub-distributors/:subDistributorId
 * @access  Private (Gold and Platinum Partners only)
 */
export const updateSubDistributor = async (req, res) => {
    const parentPartner = req.partner;
    const { subDistributorId } = req.params;
    const { tierID, status } = req.body;
    
    // Using a transaction to ensure data integrity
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
        let oldTierID = subDistributor.tierID;

        if (tierID) {
            if (parentPartner.tierID === TIER_LEVELS.GOLD && tierID > TIER_LEVELS.GOLD) {
                await t.rollback();
                return res.status(403).json({ message: 'Gold partners can only manage Gold or Silver sub-distributors.' });
            }
            subDistributor.tierID = tierID;
            if (tierID < oldTierID) {
                wasDemoted = true;
            }
        }

        if (status) {
            subDistributor.status = status;
        }

        await subDistributor.save({ transaction: t });

        // Cascading Demotion Logic
        if (wasDemoted) {
            logger.info(`Partner ${subDistributorId} was demoted. Checking for cascading demotions.`);
            await Partner.update(
                { tierID: subDistributor.tierID },
                {
                    where: {
                        parentPartnerID: subDistributor.partnerID,
                        tierID: { [Op.gt]: subDistributor.tierID } // Find children with a higher tier
                    },
                    transaction: t
                }
            );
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

/**
 * @desc    View total sales of direct sub-distributors.
 * @route   GET /api/partners/sub-distributors/sales
 * @access  Private
 */
export const getSubDistributorSales = async (req, res) => {
    const parentPartnerId = req.partner.partnerID;

    try {
        const subDistributors = await Partner.findAll({
            where: { parentPartnerID: parentPartnerId, status: 'Approved' },
            attributes: ['partnerID', 'userName', 'fullName']
        });

        if (subDistributors.length === 0) {
            return res.status(200).json({ message: 'You have no active sub-distributors.', salesData: [] });
        }

        const subDistributorIds = subDistributors.map(p => p.partnerID);

        const salesData = await User.findAll({
            where: {
                partnerID: { [Op.in]: subDistributorIds },
                registrationStatus: 'Completed'
            },
            attributes: [
                'partnerID', [db.sequelize.fn('COUNT', db.sequelize.col('userID')), 'totalSales']
            ],
            group: ['partnerID'],
            raw: true
        });

        const responseData = subDistributors.map(sub => {
            const sale = salesData.find(s => s.partnerID === sub.partnerID);
            return {
                partnerID: sub.partnerID,
                userName: sub.userName,
                fullName: sub.fullName,
                totalSales: sale ? parseInt(sale.totalSales, 10) : 0
            };
        });

        const totalSalesAcrossAll = responseData.reduce((acc, curr) => acc + curr.totalSales, 0);

        return res.status(200).json({
            message: 'Successfully retrieved sales data for sub-distributors.',
            totalSalesAcrossAll,
            salesByDistributor: responseData
        });

    } catch (err) {
        logger.error(`Error fetching sales data for parent ${parentPartnerId}:`, err);
        res.status(500).json({ message: 'Failed to retrieve sales data.' });
    }
};
