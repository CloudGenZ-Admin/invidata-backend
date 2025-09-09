import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import db from '../models/index.js';
import logger from '../utils/logger.js';

const { User, Partner, Admin } = db;
const AdminPermission = db.AdminPermission;

const decodeAuthToken = (authHeader) => {
  if (!authHeader?.startsWith('Bearer ')) {
    const e = new Error('No token provided');
    e.name = 'NoTokenError';
    throw e;
  }
  const token = authHeader.split(' ')[1];
  return jwt.verify(token, env.JWT_SECRET);
};


export const verifyToken = async (req, res, next) => {
  try {
    const decoded = decodeAuthToken(req.headers.authorization);
     
    const user = await User.findByPk(decoded.userID, {
      attributes: {
        exclude: [
          'userPassword', 'otp', 'otpExpiresAt', 'resetToken', 'resetTokenExpiresAt',
          'userEmailOtp', 'userMobileOtp', 'userEmailOtpExpiresAt', 'userMobileOtpExpiresAt'
        ]
      }
    });

    if (user.passwordChangedAt && decoded.iat * 1000 < new Date(user.passwordChangedAt).getTime()) {
      return res.status(401).json({ message: 'Password changed. Please login again.' });
    }

    if (!user) {
      logger.warn(`User not found with ID: ${decoded.userID}`);
      return res.status(403).json({ message: 'Invalid token' });
    }

    req.user = user;
    return next();

  } catch (err) {
    logger.error(`User token verification failed: ${err.message}`);

    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Token expired' });
    }
    if (err.name === 'NoTokenError' || err.message === 'No token provided') {
      return res.status(401).json({ message: 'No token provided' });
    }
    return res.status(403).json({ message: 'Invalid token' });
  }
};

export const isTeamOwner = (req, res, next) => {
  if (req.user?.userType === 'Multiple User') return next();
  logger.warn(`User ${req.user?.userID} is not a Team Owner`);
  return res.status(403).json({ message: 'Forbidden: Only team owners allowed' });
};

export const isSubUser = (req, res, next) => {
  if (req.user?.userType === 'Sub User') return next();
  logger.warn(`User ${req.user?.userID} is not a Sub-user`);
  return res.status(403).json({ message: 'Forbidden: Only sub-users allowed' });
};


export const protectPartner = async (req, res, next) => {
  try {
    const decoded = decodeAuthToken(req.headers.authorization);


    if (!decoded?.partnerID) {
      return res.status(403).json({ message: 'Invalid token' });
    }

    const partner = await Partner.findByPk(decoded.partnerID, {
      attributes: { exclude: ['password', 'mobileOtp', 'emailOtp', 'otpExpiresAt'] }
    });

    if (!partner) {
      return res.status(403).json({ message: 'Invalid token' });
    }

    if (partner.passwordChangedAt && decoded.pwdChangedAt < partner.passwordChangedAt.getTime()) {
      return res.status(401).json({ message: 'Token expired due to password change.' });
    }
    req.partner = partner;
    return next();
  } catch (err) {
    logger.error(`Partner token verification failed: ${err.message}`);

    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Token expired' });
    }
    if (err.name === 'NoTokenError' || err.message === 'No token provided') {
      return res.status(401).json({ message: 'No token provided' });
    }
    return res.status(403).json({ message: 'Invalid token' });
  }
};


export const verifyAdminAccessToken = async (req, res, next) => {
  try {
    const decoded = decodeAuthToken(req.headers.authorization);

    const admin = await Admin.findByPk(decoded.userID, {
      attributes: { exclude: ['userPassword'] }
    });

    if (!admin) {
      return res.status(403).json({ message: 'Invalid token' });
    }

    const templatePermissions = await AdminPermission.findAll();
    admin.Permissions = templatePermissions;
    req.admin = admin;
    return next();
  } catch (err) {
    logger.error(`Admin token verification failed: ${err.message}`);

    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Token expired' });
    }
    if (err.name === 'NoTokenError' || err.message === 'No token provided') {
      return res.status(401).json({ message: 'No token provided' });
    }
    return res.status(403).json({ message: 'Invalid token' });
  }
};

export const isSuperAdmin = (req, res, next) => {
  if (req.admin?.userType === 'SuperAdmin' || req.admin?.userType === 'Admin') return next();
  return res.status(403).json({ message: ' Only SuperAdmin can perform this action' });
};

export const isAdmin = (req, res, next) => {
  if (['Admin', 'SuperAdmin'].includes(req.admin?.userType)) return next();
  return res.status(403).json({ message: 'Only Admins can perform this action' });
};

export const checkPermission = (entityType, action) => {
  return (req, res, next) => {
    const admin = req.admin;

    if (admin.userType === 'SuperAdmin') {
      return next();
    }

    if (admin.userType === 'Admin') {
      const permissions = admin.Permissions || [];
      const entityPermission = permissions.find(p => p.entityType === entityType);

      if (entityPermission) {
        const actionKey = `can${action.charAt(0).toUpperCase() + action.slice(1)}`;
        if (entityPermission[actionKey] === true) {
          return next();
        }
      }
    }

    return res.status(403).json({ message: `Forbidden: You do not have permission to ${action} ${entityType}s.` });
  };
};
