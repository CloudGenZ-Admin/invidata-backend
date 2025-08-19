import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import env from '../../config/env.js';
import db from '../../models/index.js';
import logger from '../../utils/logger.js'
const Admin = db.Admin;

const AdminPermission = db.AdminPermission;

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
  const { adminRefreshToken } = req.body;

  if (!adminRefreshToken) {
    return res.status(401).json({ message: 'Refresh token required' });
  }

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
    const { userEmail, password } = req.body;
    const admin = await Admin.findOne({ where: { userEmail } });

    if (!admin) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const isPasswordValid = await bcrypt.compare(password, admin.userPassword);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Invalid email or password' });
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


export const getAllAdmins = async (req, res) => {
  try {
    const admins = await Admin.findAll({
      // where: { userType: 'Admin' },
      attributes: { exclude: ['userPassword'] },
      order: [['createdAt', 'DESC']]
    });

    res.json(admins);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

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
    res.json({ message: 'Admin deleted successfully' });
  } catch (err) {
    await t.rollback();
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

//  Permition Controllers 

export const upsertPermissions = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    const { permissions } = req.body;

    if (!permissions || !Array.isArray(permissions)) {
      await t.rollback();
      return res.status(400).json({ message: "Permissions array is required" });
    }

   
    for (const perm of permissions) {
      if (!["Client", "Partner"].includes(perm.entityType)) {
        await t.rollback();
        return res.status(400).json({ message: "Invalid entityType found" });
      }

      await AdminPermission.upsert(
        {
          entityType: perm.entityType,
          canCreate: perm.canCreate ?? false,
          canUpdate: perm.canUpdate ?? false,
          canDelete: perm.canDelete ?? false,
        },
        { transaction: t }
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


export const getAdminDashboardStats = async (req, res) => {
  try {
  
    const [totalPartners, totalClients] = await Promise.all([
      Partner.count(),
      User.count(),
    ]);

  
    const totalRevenue = "150000.00";
    const totalCommissionPaid = "15000.00";

   
    res.status(200).json({
      success: true,
      message: "Dashboard statistics fetched successfully.",
      data: {
        totalPartners,
        totalClients,
        totalRevenue,
        totalCommissionPaid,
      },
    });
  } catch (error) {
   
    logger.error('Error fetching admin dashboard stats:', error);

    res.status(500).json({ 
        success: false, 
        message: 'An error occurred while fetching dashboard statistics.'
    });
  }
};


// Admin DiscountCoupon 