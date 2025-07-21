import jwt from 'jsonwebtoken';
import env from '../config/env.js';

import db from '../models/index.js';

const Partner = db.Partner;


export const verifyToken = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer '))
    return res.status(401).json({ message: 'No token provided' });
  try {
    const token = header.split(' ')[1];
    req.user = jwt.verify(token, env.JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid token' });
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