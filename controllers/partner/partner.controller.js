import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../../models/index.js';
import { generateOTP, hashOTP } from '../../utils/otp.js';
import { sendVerificationEmail } from '../../utils/sendEmail.js';
import logger from '../../utils/logger.js';
import env from '../../config/env.js';

const Partner = db.Partner;
const PartnerRefreshToken = db.PartnerRefreshToken;

const generateAccessToken = (partner) => {
  return jwt.sign({ partnerID: partner.partnerID, email: partner.email }, env.JWT_SECRET, { expiresIn: '15m' });
};

const createRefreshToken = async (partnerID) => {
  const token = jwt.sign({ partnerID }, env.JWT_REFRESH_SECRET, { expiresIn: '7d' });
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await PartnerRefreshToken.create({ token, partnerId: partnerID, expiresAt });
  return token;
};

export const register = async (req, res) => {
  const { fullName, mobileNumber, email, password, altEmail, whatsappNumber } = req.body;

  if (!fullName || !mobileNumber || !email || !password || !altEmail || !whatsappNumber) {
    return res.status(400).json({ message: 'Full name, mobile number, email, and password are required.' });
  }

  try {
    const partnerExists = await Partner.findOne({ where: { email } });
    if (partnerExists) {
      return res.status(409).json({ message: 'Partner with this email already exists.' });
    }
    const hashedPassword = await bcrypt.hash(password, 12);
    const mobileOtp = hashOTP('123456'); // Always use 123456 for mobile 2FA, hashed
    const emailOtpRaw = generateOTP();
    const emailOtp = hashOTP(emailOtpRaw);
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const newPartner = await Partner.create({
      fullName,
      mobileNumber,
      email,
      password: hashedPassword,
      altEmail,
      whatsappNumber,
      mobileOtp,
      emailOtp,
      otpExpiresAt,
      isMobileVerified: false,
      isEmailVerified: false,
    });
    logger.info(`Saving emailOtp to DB: ${emailOtpRaw}`);
    logger.info(`Sending emailOtp: ${emailOtpRaw}`);
    await sendVerificationEmail(email, emailOtpRaw);
    logger.info(`Partner Signup: Email OTP for ${email} is ${emailOtpRaw}`);
    logger.info(`Partner Signup: Mobile OTP for ${mobileNumber} is 123456`);
    res.status(201).json({
      message: 'Registration successful. Please check your email and mobile for OTPs to verify your account.',
      partnerId: newPartner.partnerID
    });
  } catch (error) {
    logger.error('Partner registration failed:', error);
    res.status(500).json({ message: 'Server error during registration.' });
  }
};

export const verifyOtp = async (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) {
    return res.status(400).json({ message: 'Email and OTP are required.' });
  }



  try {
    const partner = await Partner.findOne({ where: { email } });
    if (!partner) {
      return res.status(404).json({ message: 'Partner not found.' });
    }
    if (new Date() > partner.otpExpiresAt) {
      return res.status(400).json({ message: 'OTP has expired. Please request a new one.' });
    }
    let verified = false;
    if (partner.emailOtp && !partner.isEmailVerified && partner.emailOtp === hashOTP(otp)) {
      await partner.update({ isEmailVerified: true, emailOtp: null });
      verified = true;
    }
    if (partner.mobileOtp && !partner.isMobileVerified && partner.mobileOtp === hashOTP(otp)) {
      await partner.update({ isMobileVerified: true, mobileOtp: null });
      verified = true;
    }
    if (!verified) {
      return res.status(400).json({ message: 'Invalid OTP.' });
    }
    const updatedPartner = await Partner.findByPk(partner.partnerID);
    if (updatedPartner.isEmailVerified && updatedPartner.isMobileVerified) {
      await updatedPartner.update({ otpExpiresAt: null });
      return res.status(200).json({ message: 'Account successfully verified! You can now log in.' });
    } else {
      const nextVerification = updatedPartner.isEmailVerified ? 'mobile' : 'email';
      return res.status(200).json({ message: `Verification successful. Please verify your ${nextVerification} now.` });
    }
  } catch (error) {
    logger.error('OTP verification failed:', error);
    res.status(500).json({ message: 'Server error during OTP verification.' });
  }
};

export const login = async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required.' });
  }



  try {
    const partner = await Partner.findOne({ where: { email } });
    if (!partner || !(await bcrypt.compare(password, partner.password))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }
    if (!partner.isEmailVerified || !partner.isMobileVerified) {
      return res.status(403).json({ message: 'Account not fully verified. Please verify both your email and mobile number.' });
    }

    if (!partner.is2FACompleted) {
      // For dev: always use 123456 as OTP, hash and store it
      const otp = '123456';
      const hashedOTP = hashOTP(otp);
      await partner.update({ mobileOtp: hashedOTP, otpExpiresAt: new Date(Date.now() + 5 * 60 * 1000) });
      logger.info(`2FA OTP for ${partner.mobileNumber}: 123456`);
      return res.status(200).json({ message: 'A one-time verification OTP has been sent to your mobile.', twoFA: true });
    }
    const accessToken = generateAccessToken(partner);
    const refreshToken = await createRefreshToken(partner.partnerID);
    return res.status(200).json({ accessToken, refreshToken });
  } catch (error) {
    logger.error('Partner login failed:', error);
    res.status(500).json({ message: 'Server error during login.' });
  }
};

export const verify2FA = async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    return res.status(400).json({ message: 'Email and OTP are required.' });
  }



  try {
    const partner = await Partner.findOne({ where: { email } });
    if (!partner || !partner.mobileOtp || partner.mobileOtp !== hashOTP(otp) || new Date() > partner.otpExpiresAt) {
      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }
    await partner.update({ mobileOtp: null, otpExpiresAt: null, is2FACompleted: true });
    

    return res.status(200).json({ message: 'Verification successful. You can now log in to complete your profile.' });
  } catch (error) {
    logger.error('Partner 2FA verification failed:', error);
    res.status(500).json({ message: 'Server error during 2FA verification.' });
  }
};

export const refresh = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Refresh token is missing.' });
    }
    const token = authHeader.split(' ')[1];
    const record = await PartnerRefreshToken.findOne({ where: { token } });
    if (!record) {
      return res.status(403).json({ message: 'Invalid refresh token.' });
    }
    if (new Date() > record.expiresAt) {
      await record.destroy();
      return res.status(403).json({ message: 'Refresh token expired. Please log in again.' });
    }
    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
    const partner = await Partner.findByPk(decoded.partnerID);
    if (!partner) {
      return res.status(403).json({ message: 'Partner associated with this token not found.' });
    }
    // Token Rotation: Delete old token and issue new ones
    await record.destroy();
    const accessToken = generateAccessToken(partner);
    const refreshToken = await createRefreshToken(partner.partnerID);
    return res.status(200).json({ accessToken, refreshToken });
  } catch (error) {
    logger.error('Partner refresh token failed:', error);
    res.status(500).json({ message: 'Server error during token refresh.' });
  }
};

export const completeProfile = async (req, res) => {
  
    const partnerId = req.partner.partnerID;
    const { companyName, businessType, gstNumber, panNumber, companyWebsite, addressStreet, addressCity, addressState, addressPincode } = req.body;
    // Validate required fields
    if (!companyName || !businessType || !panNumber || !addressStreet || !addressCity || !addressState || !addressPincode  ) {
        return res.status(400).json({ message: 'All fields are required to complete the profile.' });
    }

    try {
        const partner = await Partner.findByPk(partnerId);
        if (!partner) {
            return res.status(404).json({ message: 'Partner not found.' });
        }

        if (partner.isProfileComplete) {
            return res.status(400).json({ message: 'Profile has already been completed.' });
        }

        await partner.update({
            companyName,
            businessType,
            gstNumber,
            panNumber,
            companyWebsite,
            addressStreet,
            addressCity,
            addressState,
            addressPincode,
            isProfileComplete: true, 
            status: 'Pending'
        });

        res.status(200).json({
            message: 'Profile completed successfully. Your application is now pending approval.'
        });

    } catch (error) {
        logger.error('Profile completion failed:', error);
        res.status(500).json({ message: 'Server error during profile completion.' });
    }
};