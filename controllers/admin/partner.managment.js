import db from '../../models/index.js';
import { Op } from 'sequelize';
import bcrypt from 'bcrypt';
import logger from '../../utils/logger.js';
import fs from 'fs/promises';
import short from 'short-uuid';

import { sendPartnerStatusEmail, sendPartnerCreatedByAdminEmail, sendPartnerStatusRejectedEmail } from '../../utils/sendEmail.js';
import { checkDiskSpace } from '../../storage/diskMonitor.js';
import { saveFileFromMemory } from '../../storage/fileUtils.js';
import { validateMagicBytes } from '../../storage/fileScanner.js';

const Partner = db.Partner;
const PartnerDocument = db.PartnerDocument;
const User = db.User;
const PartnerRefreshToken = db.PartnerRefreshToken;

export const getPartnerDashboardStats = async (req, res) => {
    try {
        const totalPartners = await Partner.count();
        const approvedPartners = await Partner.count({ where: { status: 'Approved' } });
        const pendingPartners = await Partner.count({ where: { status: 'Pending' } });
        const rejectedPartners = await Partner.count({ where: { status: 'Rejected' } });

        res.status(200).json({
            totalPartners,
            activePartners: approvedPartners,
            pendingPartners,
            rejectedPartners,
        });
    } catch (error) {
        logger.error('Error fetching partner dashboard stats:', error);
        res.status(500).json({ message: 'Failed to fetch dashboard stats.' });
    }
};

export const getAllPartners = async (req, res) => {
    try {
        const query = req.validatedQuery || {};
        let page = 1;
        let limit = 10;
        if ('page' in query && !isNaN(Number(query.page))) page = Number(query.page);
        if ('limit' in query && !isNaN(Number(query.limit))) limit = Number(query.limit);
        const offset = (page - 1) * limit;
        let whereClause = {};

        const { count, rows } = await Partner.findAndCountAll({
            where: whereClause,
            attributes: {

                include: [
                    [
                        db.sequelize.literal(
                            `(SELECT COUNT(*) FROM Users WHERE Users.partnerID = Partner.partnerID)`
                        ),
                        'clientCount'
                    ]
                ],

                exclude: [
                    'password', 'mobileOtp', 'emailOtp', 'otpExpiresAt',
                    'partnerEmailOtp', 'partnerMobileOtp',
                    'partnerEmailOtpExpiresAt', 'partnerMobileOtpExpiresAt'
                ]

            },

            limit: parseInt(limit),
            offset: parseInt(offset),
            order: [['createdAt', 'DESC']],
        });

        res.status(200).json({
            totalItems: count,
            totalPages: Math.ceil(count / limit),
            currentPage: page,
            partners: rows,
        });
    } catch (error) {
        logger.error('Error fetching all partners for admin:', error);
        res.status(500).json({ message: 'Failed to fetch partners.' });
    }
};

export const getPartnerById = async (req, res) => {
    try {
        const { id } = req.params;


        const partner = await Partner.findByPk(id, {
            attributes: {
                exclude: [
                    'password', 'mobileOtp', 'emailOtp', 'otpExpiresAt',
                    'partnerEmailOtp', 'partnerMobileOtp', 'partnerEmailOtpExpiresAt',
                    'partnerMobileOtpExpiresAt'
                ]
            },
            include: [{
                model: PartnerDocument,
                as: 'Documents',
                attributes: ['docID', 'documentType', 'filePath', 'fileOriginalName', 'fileMimeType']
            }]
        });

        if (!partner) {
            return res.status(404).json({ message: 'Partner not found.' });
        }


        const partnerData = partner.toJSON();


        if (partnerData.Documents && partnerData.Documents.length > 0) {

            const processedDocsPromises = partnerData.Documents.map(async (doc) => {
                try {

                    const fileBuffer = await fs.readFile(doc.filePath);


                    const base64String = fileBuffer.toString('base64');


                    const fileData = `data:${doc.fileMimeType};base64,${base64String}`;


                    return {
                        docID: doc.docID,
                        documentType: doc.documentType,
                        fileOriginalName: doc.fileOriginalName,
                        fileMimeType: doc.fileMimeType,
                        fileData: fileData
                    };

                } catch (fileError) {
                    logger.error(`Could not read file for partner ${id}, docID ${doc.docID} at path: ${doc.filePath}`, fileError);


                    return null;
                }
            });


            const processedDocs = (await Promise.all(processedDocsPromises)).filter(doc => doc !== null);
            partnerData.Documents = processedDocs;
        }


        res.status(200).json(partnerData);

    } catch (error) {
        logger.error(`Error fetching partner by ID ${req.params.id}:`, error);
        res.status(500).json({ message: 'Failed to fetch partner details.' });
    }
};

export const createPartnerByAdmin = async (req, res) => {
    try {
        const { userName, email, mobileNumber, password } = req.body;
        if (await Partner.findOne({ where: { email } })) return res.status(409).json({ message: 'Email already registered.' });

        // Only check mobile number duplicates if mobile number is provided
        if (mobileNumber && mobileNumber.trim()) {
            if (await Partner.findOne({ where: { mobileNumber: mobileNumber.trim() } })) {
                return res.status(409).json({ message: 'Mobile number already registered.' });
            }
        }

        if (await Partner.findOne({ where: { userName } })) return res.status(409).json({ message: 'Username already taken.' });

        const hashedPassword = await bcrypt.hash(password, 12);

        let referralCode;
        let isCodeUnique = false;
        while (!isCodeUnique) {
            referralCode = short().new().slice(0, 8).toUpperCase();
            const existingPartnerWithCode = await Partner.findOne({ where: { referralCode } });
            if (!existingPartnerWithCode) {
                isCodeUnique = true;
            }
        }
        logger.info(`Generated unique referral code for new partner ${email}: ${referralCode}`);

        // Handle optional mobile number
        const finalMobileNumber = mobileNumber && mobileNumber.trim() ? mobileNumber.trim() : null;

        const newPartner = await Partner.create({
            ...req.body,
            mobileNumber: finalMobileNumber,
            password: hashedPassword,
            referralCode: referralCode,
            isEmailVerified: false,
            isMobileVerified: finalMobileNumber ? false : true, // Set to true if no mobile number
            isProfileComplete: false,
        });

        logger.info(`Admin created a new partner: ${email} (ID: ${newPartner.partnerID})`);
        await sendPartnerCreatedByAdminEmail(email, req.body.fullName || userName);
        res.status(201).json({ message: 'Partner created successfully by admin.', partner: newPartner });
    } catch (error) {
        logger.error('Error creating partner by admin:', error);
        res.status(500).json({ message: 'Failed to create partner.' });
    }
};

export const updatePartnerStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, rejectionReason } = req.body;
        const partner = await Partner.findByPk(id);
        if (!partner) return res.status(404).json({ message: 'Partner not found.' });
        if (partner.status === status) return res.status(400).json({ message: `Partner is already in '${status}' state.` });

        partner.status = status;
        await partner.save();

        if (status === 'Rejected') {
            await sendPartnerStatusRejectedEmail(partner.email, partner.fullName, rejectionReason);
        } else if (status === 'Approved') {
            await sendPartnerStatusEmail(partner.email, partner.fullName);
        }




        logger.info(`Admin updated partner ID ${id} status to ${status}`);
        res.status(200).json({ message: `Partner has been successfully ${status.toLowerCase()}.` });
    } catch (error) {
        logger.error('Error updating partner status:', error);
        res.status(500).json({ message: 'Failed to update partner status.' });
    }
};

export const updatePartnerByAdmin = async (req, res) => {
    const { id: partnerId } = req.params;
    let newPanPath = null;
    let newIncPath = null;
    const t = await db.sequelize.transaction();

    try {
        const partner = await Partner.findByPk(partnerId, { transaction: t });
        if (!partner) {
            await t.rollback();
            return res.status(404).json({ message: 'Partner not found.' });
        }

        const {
            fullName, mobileNumber, altEmail, whatsappNumber, companyName, businessType, gstNumber,
            panNumber, companyWebsite, addressStreet, addressCity, addressState, addressPincode,
            tier, subscriptionExpiryDate, country,
            ...otherUpdateData
        } = req.body;

        let finalMobileNumber = mobileNumber;
        if (mobileNumber !== undefined) {
            if (mobileNumber && mobileNumber.trim()) {
                if (mobileNumber.trim() !== partner.mobileNumber) {
                    const existingPartner = await Partner.findOne({
                        where: {
                            mobileNumber: mobileNumber.trim(),
                            partnerID: { [Op.ne]: partnerId }
                        },
                        transaction: t
                    });

                    if (existingPartner) {
                        await t.rollback();
                        return res.status(400).json({ message: 'Mobile number already exists for another partner.' });
                    }
                }
                finalMobileNumber = mobileNumber.trim();
            } else {
                finalMobileNumber = null;
            }
        } else {
            finalMobileNumber = partner.mobileNumber;
        }


        if (tier && partner.parentPartnerID) {
            const parentPartner = await Partner.findByPk(partner.parentPartnerID, { transaction: t });
            if (parentPartner && parentPartner.tier) {
                const tierHierarchy = { 'Silver': 1, 'Gold': 2, 'Platinum': 3 };
                const parentTierLevel = tierHierarchy[parentPartner.tier];
                const newTierLevel = tierHierarchy[tier];

                if (newTierLevel > parentTierLevel) {
                    await t.rollback();
                    return res.status(400).json({
                        message: `Sub-distributor tier (${tier}) cannot be higher than parent partner tier (${parentPartner.tier}).`
                    });
                }
            }
        }


        if (tier && tier !== partner.tier) {
            const subDistributors = await Partner.findAll({
                where: { parentPartnerID: partnerId },
                transaction: t
            });

            if (subDistributors.length > 0) {
                const tierHierarchy = { 'Silver': 1, 'Gold': 2, 'Platinum': 3 };
                const newTierLevel = tierHierarchy[tier];

                const conflictingSubDistributors = subDistributors.filter(sub => {
                    if (!sub.tier) return false;
                    return tierHierarchy[sub.tier] > newTierLevel;
                });

                if (conflictingSubDistributors.length > 0) {
                    await t.rollback();
                    const conflictingTiers = conflictingSubDistributors.map(sub => sub.tier).join(', ');
                    return res.status(400).json({
                        message: `Cannot downgrade to ${tier}. You have ${conflictingSubDistributors.length} sub-distributor(s) with higher tiers: ${conflictingTiers}. Please update their tiers first.`
                    });
                }
            }
        }

        const finalAddressState = country === 'India' ? addressState : null;
        const finalAddressPincode = country === 'India' ? addressPincode : null;

        await partner.update({
            fullName,
            mobileNumber: finalMobileNumber,
            altEmail,
            whatsappNumber,
            companyName,
            businessType,
            gstNumber,
            panNumber,
            companyWebsite,
            addressStreet,
            addressCity,
            addressState: finalAddressState,
            addressPincode: finalAddressPincode,
            tier,
            subscriptionExpiryDate,
            country,
            ...otherUpdateData
        }, { transaction: t });


        if (req.files && (req.files.panFile || req.files.incorporationFile)) {
            try {
                await checkDiskSpace();
            } catch (diskErr) {
                logger.error('Disk space check failed during admin partner update', diskErr);
                await t.rollback();
                return res.status(500).json({ message: 'Disk space check failed. Cannot upload new files.' });
            }
        }

        if (req.files?.panFile) {
            const panFileBuffer = req.files.panFile[0];
            newPanPath = await saveFileFromMemory(panFileBuffer, partnerId);
            await validateMagicBytes(newPanPath);

            const panPrev = await PartnerDocument.findOne({ where: { partnerID: partnerId, documentType: 'PAN' }, transaction: t });
            if (panPrev) {
                await fs.unlink(panPrev.filePath).catch(err => logger.warn(`Failed to delete old PAN file for Partner ${partnerId}`, err));
                await panPrev.destroy({ transaction: t });
            }
            await PartnerDocument.create({
                partnerID: partnerId, documentType: 'PAN', filePath: newPanPath,
                fileOriginalName: panFileBuffer.originalname, fileMimeType: panFileBuffer.mimetype,
            }, { transaction: t });
        }

        if (req.files?.incorporationFile) {
            const incFileBuffer = req.files.incorporationFile[0];
            newIncPath = await saveFileFromMemory(incFileBuffer, partnerId);
            await validateMagicBytes(newIncPath);

            const incPrev = await PartnerDocument.findOne({ where: { partnerID: partnerId, documentType: 'INCORPORATION' }, transaction: t });
            if (incPrev) {
                await fs.unlink(incPrev.filePath).catch(err => logger.warn(`Failed to delete old INCORPORATION file for Partner ${partnerId}`, err));
                await incPrev.destroy({ transaction: t });
            }
            await PartnerDocument.create({
                partnerID: partnerId, documentType: 'INCORPORATION', filePath: newIncPath,
                fileOriginalName: incFileBuffer.originalname, fileMimeType: incFileBuffer.mimetype,
            }, { transaction: t });
        }

        await t.commit();
        logger.info(`Admin updated details (including tier) for partner ID ${partnerId}`);
        res.status(200).json({ message: 'Partner details updated successfully by admin.' });

    } catch (err) {
        await t.rollback();
        logger.error(`Error updating partner ID ${partnerId} by admin:`, err);

        if (newPanPath) await fs.unlink(newPanPath).catch(() => { });
        if (newIncPath) await fs.unlink(newIncPath).catch(() => { });

        if (err.message.includes('malicious file')) {
            return res.status(400).json({ message: 'Invalid or malicious file detected.' });
        }

        return res.status(500).json({ message: 'Failed to update partner details.' });
    }
};


export const deletePartnerByAdmin = async (req, res) => {
    const { id } = req.params;
    const t = await db.sequelize.transaction();
    try {
        const partner = await Partner.findByPk(id, { transaction: t });
        if (!partner) {
            await t.rollback();
            return res.status(404).json({ message: 'Partner not found.' });
        }


        await partner.destroy({ transaction: t });


        await User.update({ partnerID: null }, { where: { partnerID: id }, transaction: t });


        await PartnerRefreshToken.destroy({ where: { partnerId: id }, transaction: t });
        await PartnerDocument.destroy({ where: { partnerID: id }, transaction: t });

        await t.commit();
        logger.info(`Admin soft deleted partner ID ${id}`);
        res.status(200).json({ message: 'Partner soft deleted successfully.' });
    } catch (error) {
        await t.rollback();
        logger.error(`Error soft deleting partner ID ${req.params.id}:`, error);
        res.status(500).json({ message: 'Failed to soft delete the partner.' });
    }
};

// Get active partners with time period filters
export const getActivePartners = async (req, res) => {
  try {
    // Calculate time periods for counts
    const now = new Date();
    const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const last2Weeks = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Get counts for INCLUSIVE time periods (like Active Users)
    const counts = {
      last24Hours: await Partner.count({
        where: {
          isEmailVerified: true,
          isMobileVerified: true,
          lastActivity: { [Op.gte]: last24Hours }
        }
      }),
      lastWeek: await Partner.count({
        where: {
          isEmailVerified: true,
          isMobileVerified: true,
          lastActivity: { [Op.gte]: lastWeek }
        }
      }),
      last2Weeks: await Partner.count({
        where: {
          isEmailVerified: true,
          isMobileVerified: true,
          lastActivity: { [Op.gte]: last2Weeks }
        }
      }),
      last30Days: await Partner.count({
        where: {
          isEmailVerified: true,
          isMobileVerified: true,
          lastActivity: { [Op.gte]: last30Days }
        }
      })
    };

    // Fetch all verified partners (frontend handles all filtering and pagination)
    const partners = await Partner.findAll({
      where: {
        isEmailVerified: true,
        isMobileVerified: true
      },
      attributes: [
        'partnerID',
        'fullName',
        'email',
        'tier',
        'status',
        'subscriptionExpiryDate',
        'subscriptionID',
        'lastActivity',
        'lastLogout',
        'createdAt'
      ],
      order: [['lastActivity', 'DESC']]
    });

    res.status(200).json({
      counts,
      partners
    });
  } catch (error) {
    logger.error('Error fetching active partners:', error);
    res.status(500).json({ message: 'Failed to fetch active partners.' });
  }
};