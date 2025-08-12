import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import env from '../../config/env.js';
import db from '../../models/index.js';
const Admin = db.Admin;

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
  try {
    const { userFullname, userName, userEmail, userMobile, password, userType} = req.body;

    const hashedPassword = await bcrypt.hash(password, 10);

    const admin = await Admin.create({
      userFullname,
      userName,
      userEmail,
      userMobile,
      userPassword: hashedPassword,
      userType,
      canCreate,
      canRead,
      canUpdate,
      canDelete
    });

    res.status(201).json({ message: 'Admin created successfully', admin });

  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};



export const getAllAdmins = async (req, res) => {
  try {
    const admins = await Admin.findAll();
    res.json(admins);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};


export const updateAdmin = async (req, res) => {
  try {
    const admin = await Admin.findByPk(req.params.id);
    if (!admin) {
      return res.status(404).json({ message: 'Admin not found' });
    }

    if (req.body.password) {
      req.body.userPassword = await bcrypt.hash(req.body.password, 10);
      delete req.body.password;
    }

    if (req.body.role && !['Admin', 'SuperAdmin'].includes(req.body.role)) {
      return res.status(400).json({ message: 'Invalid role' });
    }

    await admin.update(req.body);
    res.json({ message: 'Admin updated successfully', admin });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};


export const deleteAdmin = async (req, res) => {
  try {
    const admin = await Admin.findByPk(req.params.id);
    if (!admin) {
      return res.status(404).json({ message: 'Admin not found' });
    }

    await admin.destroy();
    res.json({ message: 'Admin deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

export const updateAllAdminsPermissions = async (req, res) => {
  try {
    const { canCreate, canRead, canUpdate, canDelete } = req.body;

    
    const [updatedCount] = await Admin.update(
      { canCreate, canRead, canUpdate, canDelete },
      {
        where: { userType: 'Admin' }, 
      }
    );

    res.status(200).json({
      message: `Permissions updated for ${updatedCount} admins`,
      permissions: { canCreate, canRead, canUpdate, canDelete },
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};
