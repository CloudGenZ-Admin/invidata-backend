import db from '../../models/index.js';
import { Op } from 'sequelize';
import bcrypt from 'bcrypt';
import logger from '../../utils/logger.js';
import fs from 'fs/promises';

import { sendPartnerStatusEmail , sendPartnerCreatedByAdminEmail } from '../../utils/sendEmail.js';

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
        const { search, status, page = 1, limit = 10 } = req.query;
        const offset = (page - 1) * limit;
        let whereClause = {};

        if (search) {
            whereClause[Op.or] = [
                { fullName: { [Op.like]: `%${search}%` } },
                { userName: { [Op.like]: `%${search}%` } },
                { email: { [Op.like]: `%${search}%` } },
                { companyName: { [Op.like]: `%${search}%` } },
            ];
        }

        if (status && ['Pending', 'Approved', 'Rejected', 'Hold', 'Invited'].includes(status)) {
            whereClause.status = status;
        }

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
            currentPage: parseInt(page),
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
        await sendPartnerCreatedByAdminEmail(email, fullName || userName);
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
    try {
        const { id } = req.params;
        const partner = await Partner.findByPk(id);
        if (!partner) return res.status(404).json({ message: 'Partner not found.' });
        const { password, ...updateData } = req.body;
        await partner.update(updateData);
        logger.info(`Admin updated details for partner ID ${id}`);
        res.status(200).json({ message: 'Partner details updated successfully.' });
    } catch (error) {
        logger.error(`Error updating partner ID ${req.params.id}:`, error);
        res.status(500).json({ message: 'Failed to update partner details.' });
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