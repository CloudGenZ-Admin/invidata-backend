import db from '../../models/index.js';
import { Op } from 'sequelize';
import bcrypt from 'bcrypt';
import logger from '../../utils/logger.js';
import fs from 'fs/promises';

import { sendPartnerStatusEmail , sendPartnerCreatedByAdminEmail } from '../../utils/sendEmail.js';
import { checkDiskSpace } from '../../storage/diskMonitor.js';
import { saveFileFromMemory } from '../../storage/fileUtils.js'; 
import { validateMagicBytes } from '../../storage/fileScanner.js'; 

const Partner = db.Partner;
const PartnerDocument = db.PartnerDocument;
const User = db.User;
const PartnerRefreshToken = db.PartnerRefreshToken;
const DiscountCoupon = db.DiscountCoupon;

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
                    [db.sequelize.literal(`(SELECT COUNT(*) FROM users WHERE users.partnerID = Partner.partnerID)`), 'clientCount']
                ],
                exclude: ['password', 'mobileOtp', 'emailOtp', 'otpExpiresAt', 'partnerEmailOtp', 'partnerMobileOtp', 'partnerEmailOtpExpiresAt', 'partnerMobileOtpExpiresAt']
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
            attributes: { exclude: ['password', 'mobileOtp', 'emailOtp', 'otpExpiresAt'] },
            include: [{ model: PartnerDocument, as: 'Documents', attributes: ['docID', 'documentType', 'filePath', 'fileOriginalName'] }]
        });
        if (!partner) return res.status(404).json({ message: 'Partner not found.' });
        res.status(200).json(partner);
    } catch (error) {
        logger.error(`Error fetching partner by ID ${req.params.id}:`, error);
        res.status(500).json({ message: 'Failed to fetch partner details.' });
    }
};

export const createPartnerByAdmin = async (req, res) => {
    try {
        const { userName, email, mobileNumber, password } = req.body;
        if (await Partner.findOne({ where: { email } })) return res.status(409).json({ message: 'Email already registered.' });
        if (await Partner.findOne({ where: { mobileNumber } })) return res.status(409).json({ message: 'Mobile number already registered.' });
        if (await Partner.findOne({ where: { userName } })) return res.status(409).json({ message: 'Username already taken.' });

        const hashedPassword = await bcrypt.hash(password, 12);
        const newPartner = await Partner.create({
            ...req.body,
            password: hashedPassword,
            isEmailVerified: false,
            isMobileVerified: false,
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
         await sendPartnerStatusEmail(partner.email, partner.fullName, status, rejectionReason);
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
            fullName, altEmail, whatsappNumber, companyName, businessType, gstNumber,
            panNumber, companyWebsite, addressStreet, addressCity, addressState, addressPincode,
           
            ...otherUpdateData
        } = req.body;
        
       
        await partner.update({
            fullName, altEmail, whatsappNumber, companyName, businessType, gstNumber,
            panNumber, companyWebsite, addressStreet, addressCity, addressState, addressPincode,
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

      
        if (req.files && req.files.panFile) {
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

    
        if (req.files && req.files.incorporationFile) {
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
        logger.info(`Admin updated details for partner ID ${partnerId}`);
        res.status(200).json({ message: 'Partner details updated successfully by admin.' });

    } catch (err) {
        await t.rollback();
        logger.error(`Error updating partner ID ${partnerId} by admin:`, err);

       
        if (newPanPath) await fs.unlink(newPanPath).catch(() => {});
        if (newIncPath) await fs.unlink(newIncPath).catch(() => {});
        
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
        await User.update({ partnerID: null }, { where: { partnerID: id }, transaction: t });
        const documents = await PartnerDocument.findAll({ where: { partnerID: id }, transaction: t });
        for (const doc of documents) {
            if (doc.filePath) await fs.unlink(doc.filePath).catch(err => logger.warn(`Failed to delete doc file ${doc.filePath}`, err));
        }
        await PartnerDocument.destroy({ where: { partnerID: id }, transaction: t });
        await PartnerRefreshToken.destroy({ where: { partnerId: id }, transaction: t });
        await partner.destroy({ transaction: t });
        await t.commit();
        logger.info(`Admin successfully deleted partner ID ${id}`);
        res.status(200).json({ message: 'Partner deleted successfully.' });
    } catch (error) {
        await t.rollback();
        logger.error(`Error deleting partner ID ${req.params.id}:`, error);
        res.status(500).json({ message: 'Failed to delete the partner.' });
    }
};




export const createCoupon = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    
    const { partnerID } = req.partner;

    const newCoupon = await DiscountCoupon.create({
      ...req.body,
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
  } catch (error) {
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
    logger.error(`Error deleting coupon ${id} by partner ${req.partner.partnerID}:`, error);
    res.status(500).json({ message: 'An internal server error occurred while deleting the coupon.' });
  }
};