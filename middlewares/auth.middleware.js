import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import db from '../models/index.js';
import logger from '../utils/logger.js';

const { User } = db;
const Partner = db.Partner;

export const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    logger.warn('Authorization middleware: No token provided.');
    return res.status(401).json({ message: 'Unauthorized: No token provided' });
  }

  try {
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, env.JWT_SECRET);

    
    const user = await User.findByPk(decoded.userID, {
      attributes: { 
        exclude: [
          'userPassword', 'otp', 'otpExpiresAt', 'resetToken', 'resetTokenExpiresAt',
          'userEmailOtp', 'userMobileOtp', 'userEmailOtpExpiresAt', 'userMobileOtpExpiresAt'
        ] 
      },
    });

    if (!user) {
      logger.warn(`Authorization middleware: User not found with ID: ${decoded.userID}`);
      return res.status(401).json({ message: 'Unauthorized: User not found' });
    }

    req.user = user; 
    next();
  } catch (err) {
    logger.error(`Token verification failed: ${err.message}`);
    return res.status(401).json({ message: 'Unauthorized: Invalid or expired token' });
  }
};


export const isTeamOwner = (req, res, next) => {
  if (req.user && req.user.userType === 'Multiple User') {
    return next();
  }
  logger.warn(`Authorization failed: User ${req.user.userID} is not a Team Owner.`);
  return res.status(403).json({ message: 'Forbidden: This action is only for team owners.' });
};


export const isSubUser = (req, res, next) => {
  if (req.user && req.user.userType === 'Sub User') {
    return next();
  }
  logger.warn(`Authorization failed: User ${req.user.userID} is not a Sub-user.`);
  return res.status(403).json({ message: 'Forbidden: This action is only for sub-users.' });
};


export const protectPartner = async (req, res, next) => {
  let token;
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer')) {
    try {
      token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, env.JWT_SECRET);
      
      req.partner = await Partner.findByPk(decoded.partnerID, {
        attributes: { exclude: ['password', 'mobileOtp', 'emailOtp', 'otpExpiresAt'] }
      });

      if (!req.partner) {
        return res.status(401).json({ message: 'Not authorized, partner not found' });
      }

      next();
    } catch (error) {
      console.error(error);
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }
};