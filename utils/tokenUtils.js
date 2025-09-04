import jwt from 'jsonwebtoken';
import env from '../config/env.js';

export const generateSubUserToken = (subUser, owner) => {
  const payload = {
    userID: subUser.userID,
    ownerID: owner.userID,
  };

  return jwt.sign(payload, env.SUBUSER_SECRET, { expiresIn: '24h' });
};

export const verifySubUserToken = (token) => {
  try {
    return jwt.verify(token, env.SUBUSER_SECRET);
  } catch (err) {
    return null;
  }
};
