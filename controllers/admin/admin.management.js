import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import env from '../../config/env.js';
import db from '../../models/index.js';
import logger from '../../utils/logger.js'

import { Op } from 'sequelize';

const Admin = db.Admin;
const AdminPermission = db.AdminPermission;
const DiscountCoupon = db.DiscountCoupon;
const Partner = db.Partner;
const User = db.User;
const Invoice = db.Invoice;

const { Commission } = db;


const generateAdminTokens = (userID, userType) => {
  const adminAccessToken = jwt.sign(
    { userID, userType },
    env.JWT_SECRET,
    { expiresIn: '7d' }
  );

  const adminRefreshToken = jwt.sign(
    { userID, userType },
    env.JWT_REFRESH_SECRET,
    { expiresIn: '14d' }
  );

  return { adminAccessToken, adminRefreshToken };
};

export const refreshAdminToken = async (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Refresh token required' });
  }

  const adminRefreshToken = authHeader.substring(7);

  try {
    const decoded = jwt.verify(adminRefreshToken, env.JWT_REFRESH_SECRET);

    const admin = await Admin.findByPk(decoded.userID);
    if (!admin) {
      return res.status(401).json({ message: 'Admin not found' });
    }

    const adminAccessToken = jwt.sign(
      { userID: admin.userID, userType: admin.userType },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.status(200).json({
      message: 'New access token generated',
      adminAccessToken
    });

  } catch (err) {
    return res.status(403).json({ message: 'Invalid or expired refresh token' });
  }
};

export const adminLogin = async (req, res) => {
  try {

    const { userEmail, userName, password } = req.body;
    const identifier = userEmail || userName;

    if (!identifier || !password) {
      return res.status(400).json({ message: 'Email/Username and password are required' });
    }

    const admin = await Admin.findOne({
      where: {
        [Op.or]: [
          { userEmail: identifier },
          { userName: identifier }
        ]
      }
    });


    if (!admin) {

      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const isPasswordValid = await bcrypt.compare(password, admin.userPassword);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const { adminAccessToken, adminRefreshToken } = generateAdminTokens(admin.userID, admin.userType);

    res.status(200).json({
      message: `${admin.userType} login successful`,
      adminAccessToken,
      adminRefreshToken,
      user: {
        userID: admin.userID,
        name: admin.userFullname,
        email: admin.userEmail,
        role: admin.userType
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};


export const createAdmin = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    const { userFullname, userName, userEmail, userMobile, password } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    const admin = await Admin.create({
      userFullname,
      userName,
      userEmail,
      userMobile,
      userPassword: hashedPassword,
      userType: 'Admin'
    }, { transaction: t });

    await t.commit();

    res.status(201).json({
      message: 'Admin created successfully',
      admin
    });
  } catch (err) {
    await t.rollback();
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};


export const updateAdmin = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    const adminId = req.params.id;
    const adminData = req.body;

    const admin = await Admin.findByPk(adminId);
    if (!admin) {
      await t.rollback();
      return res.status(404).json({ message: 'Admin not found' });
    }

    await admin.update(adminData, { transaction: t });

    await t.commit();

    const updatedAdmin = await Admin.findByPk(adminId, {
      attributes: { exclude: ['userPassword'] }
    });

    res.json({
      message: 'Admin updated successfully',
      admin: updatedAdmin
    });
  } catch (err) {
    await t.rollback();
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};


// We can see All Types Of Deleted Admins

export const getAllAdmins = async (req, res) => {
  try {
    const admins = await Admin.findAll({
      attributes: { exclude: ['userPassword'] },
      order: [['createdAt', 'DESC']]
    });

    const allAdmins = await Admin.findAll({ paranoid: false });
    const deletedAdmins = await Admin.findAll({
      where: { deletedAt: { [Op.ne]: null } },
      paranoid: false
    });


    res.json(admins);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }

};

// Admin Soft Delete Done
export const deleteAdmin = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    const adminId = req.params.id;
    const admin = await Admin.findByPk(adminId);

    if (!admin) {
      await t.rollback();
      return res.status(404).json({ message: 'Admin not found' });
    }


    await admin.destroy({ transaction: t });

    await t.commit();
    res.json({ message: 'Admin deleted (soft delete) successfully' });
  } catch (err) {
    await t.rollback();
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};



export const upsertPermissions = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    const { permissions: incomingPermissions } = req.body;

    if (!incomingPermissions || !Array.isArray(incomingPermissions)) {
      await t.rollback();
      return res.status(400).json({ message: "Permissions array is required" });
    }


    const allPossibleEntityTypes = [
      'Client',
      'Partner',
      'Coupon',
      'SystemConfiguration',
      'Admin',
      'Commission'
    ];


    const permissionsMap = new Map();
    for (const perm of incomingPermissions) {
      if (!allPossibleEntityTypes.includes(perm.entityType)) {
        await t.rollback();
        return res.status(400).json({ message: `Invalid entityType found: ${perm.entityType}` });
      }
      permissionsMap.set(perm.entityType, perm);
    }


    for (const entity of allPossibleEntityTypes) {

      const permData = permissionsMap.get(entity);

      await AdminPermission.upsert(
        {
          entityType: entity,

          canCreate: permData ? (permData.canCreate ?? false) : false,
          canUpdate: permData ? (permData.canUpdate ?? false) : false,
          canDelete: permData ? (permData.canDelete ?? false) : false,
        },
        {

          conflictFields: ['entityType'],
          transaction: t
        }
      );
    }

    await t.commit();

    const allPermissions = await AdminPermission.findAll({
      order: [["entityType", "ASC"]],
    });

    res.json({
      message: "Permissions updated successfully",
      permissions: allPermissions,
    });
  } catch (err) {
    await t.rollback();
    res.status(500).json({ message: "Server error", error: err.message });
  }
};



export const getAllPermissions = async (req, res) => {
  try {
    const permissions = await AdminPermission.findAll({
      order: [["entityType", "ASC"]],
    });

    res.json(permissions);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// Admin Dashboard
//  here in this controller 
export const getAdminDashboardStats = async (req, res) => {
  try {
    const partners = await Partner.findAll({
      include: [
        {
          model: User,
          as: 'Clients',
          attributes: ['userID', 'userFullname', 'userEmail']
        },
        {
          model: Partner,
          as: 'SubPartners',
          include: [
            {
              model: User,
              as: 'Clients',
              attributes: ['userID', 'userFullname', 'userEmail']
            }
          ]
        }
      ]
    });

    let totalRevenue = 0;
    let totalCommission = 0;

    const partnerStats = [];

    for (const partner of partners) {
      if (!isPartnerSubscriptionActive(partner)) continue;

      let partnerRevenue = 0;
      let partnerCommission = 0;

     
      const partnerInvoices = await Invoice.findAll({
        where: { partnerID: partner.partnerID },
        attributes: ['amount', 'invoiceType'],
        raw: true
      });

      for (const invoice of partnerInvoices) {
        const amount = parseFloat(invoice.amount || 0);
        partnerRevenue += amount;

        const commissionRate = invoice.invoiceType === 'FirstInvoice' ? 0.1 : invoice.invoiceType === 'Renewal' ? 0.05 : 0;
        partnerCommission += amount * commissionRate;
      }

     
      const bonusCommissions = await checkAndApplyBonus(partner, partnerRevenue);
      for (const bonus of bonusCommissions) {
        partnerCommission += parseFloat(bonus.amount || 0);
      }

      
      let subPartnerRevenue = 0;
      let subPartnerCommission = 0;
      for (const sub of partner.SubPartners || []) {
        if (!isPartnerSubscriptionActive(sub)) continue;

        const subInvoices = await Invoice.findAll({
          where: { partnerID: sub.partnerID },
          attributes: ['amount', 'invoiceType'],
          raw: true
        });

        for (const invoice of subInvoices) {
          const amount = parseFloat(invoice.amount || 0);
          subPartnerRevenue += amount;

          const commissionRate = invoice.invoiceType === 'FirstInvoice' ? 0.1 : invoice.invoiceType === 'Renewal' ? 0.05 : 0;
          subPartnerCommission += amount * commissionRate;
        }

        const subBonusCommissions = await checkAndApplyBonus(sub, subPartnerRevenue);
        for (const bonus of subBonusCommissions) {
          subPartnerCommission += parseFloat(bonus.amount || 0);
        }
      }

      const partnerTotalRevenue = partnerRevenue + subPartnerRevenue;
      const partnerTotalCommission = partnerCommission + subPartnerCommission;

      totalRevenue += partnerTotalRevenue;
      totalCommission += partnerTotalCommission;

      partnerStats.push({
        partnerID: partner.partnerID,
        name: partner.partnerName || partner.userFullname,
        revenue: partnerTotalRevenue.toFixed(2),
        commission: partnerTotalCommission.toFixed(2)
      });
    }

    res.status(200).json({
      success: true,
      message: "Dashboard statistics fetched successfully",
      data: {
        totalRevenue: totalRevenue.toFixed(2),
        totalCommissionPaid: totalCommission.toFixed(2),
        partnerStats
      }
    });

  } catch (error) {
    logger.error('Error fetching admin dashboard stats:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching dashboard stats',
      error: error.message
    });
  }
};

// Coupon Management
export const createCoupon = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {

    const { userID, userType } = req.admin;

    const newCoupon = await DiscountCoupon.create({
      ...req.body,
      creatorID: userID,
      creatorType: userType,
    }, { transaction: t });

    await t.commit();
    logger.info(`Coupon '${newCoupon.couponCode}' created by ${userType} (ID: ${userID})`);
    res.status(201).json({ message: `Coupon created by ${userType} successfully.`, coupon: newCoupon });
  } catch (error) {
    await t.rollback();

    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ message: 'This coupon code already exists.' });
    }
    logger.error(`Error creating coupon by ${req.admin?.userType} (ID: ${req.admin?.userID}):`, error);
    res.status(500).json({ message: 'An internal server error occurred while creating the coupon.' });
  }
};

export const getAllCoupons = async (req, res) => {
  try {
    const coupons = await DiscountCoupon.findAll({
      order: [['createdAt', 'DESC']],
    });
    res.status(200).json(coupons);
  } catch (error) {
    logger.error('Error fetching all coupons for admin:', error);
    res.status(500).json({ message: 'An internal server error occurred while fetching coupons.' });
  }
};

export const deleteCoupon = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    const { id } = req.params;
    const result = await DiscountCoupon.destroy({
      where: { couponID: id },
      transaction: t,
    });

    if (result === 0) {
      await t.rollback();
      return res.status(404).json({ message: 'Coupon not found.' });
    }

    await t.commit();
    logger.info(`Coupon ID ${id} deleted by ${req.admin?.userType} (ID: ${req.admin?.userID})`);
    res.status(200).json({ message: 'Coupon deleted successfully.' });
  } catch (error) {
    await t.rollback();
    logger.error(`Error deleting coupon ID ${req.params.id}:`, error);
    res.status(500).json({ message: 'An internal server error occurred while deleting the coupon.' });
  }
};

// Block Feature  For Client and Partner Also Unblock Feature


export const toggleBlockClient = async (req, res) => {
  try {
    const { id } = req.params;
    const { action } = req.body;

    const user = await User.findByPk(id);
    if (!user) return res.status(404).json({ message: "Client not found" });

    await user.update({ isBlocked: action === "block" });

    res.status(200).json({
      message: `Client has been ${action === "block" ? "blocked" : "unblocked"} successfully`,
      user
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};



export const toggleBlockPartner = async (req, res) => {
  try {
    const { id } = req.params;
    const { action } = req.body;

    const partner = await Partner.findByPk(id);
    if (!partner) return res.status(404).json({ message: "Partner not found" });

    await partner.update({ isBlocked: action === "block" });

    res.status(200).json({
      message: `Partner has been ${action === "block" ? "blocked" : "unblocked"} successfully`,
      partner
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};