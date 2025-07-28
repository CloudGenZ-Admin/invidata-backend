import crypto from 'crypto';

export const generateOTP = () => {
  // return crypto.randomInt(100000, 999999).toString();
  return '123456'
};

export const hashOTP = (otp) => {
  return crypto.createHash('sha256').update(otp).digest('hex');
};