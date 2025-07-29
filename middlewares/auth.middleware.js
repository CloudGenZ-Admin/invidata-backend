import jwt from 'jsonwebtoken';
import env from '../config/env.js';

import db from '../models/index.js';

const Partner = db.Partner;


const { User } = db;

export const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    logger.warn(' No token provided for user');
    return res.status(401).json({ message: 'Unauthorized: No token' });
  }

  try {
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, env.JWT_SECRET);

    const user = await User.findByPk(decoded.userID, {
      attributes: { exclude: ['password'] },
    });

    if (!user) {
      logger.warn(` User not found with ID: ${decoded.userID}`);
      return res.status(401).json({ message: 'Unauthorized: User not found' });
    }

    req.user = user;
    req.userType = user.userType;
    logger.info(`User verified: ${user.email} (${user.userType})`);

    next();
  } catch (err) {
    logger.error(` Token verification failed: ${err.message}`);
    return res.status(401).json({ message: 'Unauthorized: Invalid or expired token' });
  }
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