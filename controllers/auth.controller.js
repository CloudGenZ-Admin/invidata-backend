import db from '../models/index.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import { generateOTP, hashOTP } from '../utils/otp.js';
import { sendOTPSMS } from '../utils/sms.js';
import { sendVerificationEmail} from '../utils/sendEmail.js';
import logger from '../utils/logger.js';
import env from '../config/env.js';

const User = db.User;
const RefreshToken = db.RefreshToken;

// Helpers
const generateAccessToken = (user) => {
  if (!user.userID) {
    logger.error('generateAccessToken: user.userID missing!', { user });
    throw new Error('User ID missing for access token');
  }
  return jwt.sign({ userID: user.userID, userEmail: user.userEmail, userName: user.userName ,  emailVerified: user.userEmailOTPVerified ,  
      mobileVerified: user.userMobileOTPVerified  }, env.JWT_SECRET, { expiresIn: '15m' });
};

const createRefreshToken = async (userID) => {
  if (!userID) {
    logger.error('createRefreshToken: userID missing!');
    throw new Error('userID missing for refresh token');
  }
  const token = jwt.sign({ userID }, env.JWT_REFRESH_SECRET, { expiresIn: '7d' });
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await RefreshToken.create({ token, userId: userID, expiresAt }); // model expects userId field
  return token;
};

const findUserByIdentifier = async (identifier) => {
  return await User.findOne({
    where: {
      [Op.or]: [
        { userEmail: identifier },
        { userMobile: identifier },
        { userName: identifier }
      ],
    },
  });
};

// Register
export const register = async (req, res) => {
  let newUser = null;
  try {
    const { userFullname, userName, userEmail, userMobile, userPassword, address, referral } = req.body;
    if (!userFullname || !userName || !userEmail || !userMobile || !userPassword ,!address ) {
      return res.status(400).json({ message: 'Full name, username, email, mobile number, and password are required.' });}

    if (await User.findOne({ where: { userEmail } })) {
      return res.status(409).json({ message: 'A user with this email already exists.' });
    }
    if (await User.findOne({ where: { userMobile } })) {
      return res.status(409).json({ message: 'A user with this mobile number already exists.' });
    }
    if (await User.findOne({ where: { userName } })) {
      return res.status(409).json({ message: 'A user with this username already exists.' });
    }

    const hashed = await bcrypt.hash(userPassword, 12);
    // For dev: always use 123456 as OTP
    const otp = '123456';
    const hashedOTP = hashOTP(otp);
    console.log(req.body);
    

    newUser = await User.create({
      userFullname, userName, userEmail, userMobile, address,
      userPassword: hashed,
      referral, // store referral if provided
      otp: hashedOTP,
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      isVerified: false
    });

    // Simulate sending OTP (always 123456)
    // await sendOTPSMS(userMobile, otp); // Disabled for local/dev testing without SMS
    // await sendOTPEmail(userEmail, otp); // Disabled for dev
    logger.info(`Signup OTP for ${userEmail}: 123456`);

    return res.status(201).json({ message: 'User created. An OTP has been sent to your mobile and email for verification.' });
  } catch (err) {
    logger.error('Registration failed:', err);
    if (newUser) {
      await User.destroy({ where: { userId: newUser.userId } });
    }
    return res.status(500).json({ message: 'Could not register user. Please try again later.' });
  }
};

// Verify signup OTP
export const verifySignupOTP = async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    if (!identifier || !otp) {
      return res.status(400).json({ message: 'Identifier and OTP are required.' });}

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.isVerified) return res.status(400).json({ message: 'Account already verified.' });

    // Accept 123456 as valid OTP for dev
    if (otp !== '123456') {
      const hashedOTP = hashOTP(otp);
      if (user.otp !== hashedOTP || new Date() > user.otpExpiresAt) {
        return res.status(400).json({ message: 'Invalid or expired OTP.' });
      }
    }
    await user.update({ isVerified: true, otp: null, otpExpiresAt: null });
    return res.status(200).json({ message: 'Verification successful. You can now log in.' });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

// Login
export const login = async (req, res) => {
  try {
    const { identifier, password } = req.body;
    if (!identifier || !password) {
      return res.status(400).json({ message: 'Identifier and password are required.' });}



    const user = await findUserByIdentifier(identifier);
    if (!user || !(await bcrypt.compare(password, user.userPassword))) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }
    if (!user.isVerified) {
      return res.status(403).json({ message: 'Account not verified. Please verify your account first.' });
    }

    if (!user.is2FACompleted) {
      // For dev: always use 123456 as OTP, hash and store it (same as email OTP)
      const otp = '123456';
      const hashedOTP = hashOTP(otp);
      await user.update({ otp: hashedOTP, otpExpiresAt: new Date(Date.now() + 5 * 60 * 1000) });
      // No actual SMS/email sending for dev
      logger.info(`2FA OTP for ${user.userMobile}: 123456`);
      return res.status(200).json({ message: 'A 2FA OTP has been sent to your mobile.', twoFA: true });
    }

    const accessToken = generateAccessToken(user);
    const refreshToken = await createRefreshToken(user.userID);

    return res.status(200).json({ accessToken, refreshToken });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

// Verify 2FA
export const verify2FA = async (req, res) => {
  try {
    const { identifier, otp } = req.body;


    if (!identifier || !otp) {
      return res.status(400).json({ message: 'Identifier and OTP are required.' });}


    const user = await findUserByIdentifier(identifier);

    // Always hash and compare OTP for 2FA (same as email OTP)
    const hashedOTP = hashOTP(otp);
   // console.log({ userOtp: user?.otp, inputOtp: otp, hashedOTP, expiresAt: user?.otpExpiresAt, now: new Date() });
    if (!user || user.otp !== hashedOTP || new Date() > user.otpExpiresAt) {
      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    await user.update({ otp: null, otpExpiresAt: null, is2FACompleted: true, userMobileOTPVerified: 'Yes' });
    const accessToken = generateAccessToken(user);
    const refreshToken = await createRefreshToken(user.userID);

    return res.status(200).json({ accessToken, refreshToken });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

// Refresh Token
export const refresh = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Refresh token is missing.' });
    }

    const token = authHeader.split(' ')[1];
    const record = await RefreshToken.findOne({ where: { token } });

    if (!record) {
      return res.status(403).json({ message: 'Invalid refresh token.' });
    }

    if (new Date() > record.expiresAt) {
      await record.destroy();
      return res.status(403).json({ message: 'Refresh token expired. Please log in again.' });
    }

    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
    const user = await User.findByPk(decoded.userID);

    if (!user) {
      return res.status(403).json({ message: 'User associated with this token not found.' });
    }

    // Token Rotation: Delete old token and issue new ones
    await record.destroy();
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = await createRefreshToken(user.userId);

    return res.status(200).json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
  } catch (err) {
    logger.error('Refresh token error:', err);
    if (err instanceof jwt.JsonWebTokenError) {
      return res.status(403).json({ message: 'Malformed or invalid refresh token.' });
    }
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

// Logout
export const logout = async (req, res) => {
  try {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      const token = header.split(' ')[1];
      // Note: This logs out the specific refresh token provided.
      await RefreshToken.destroy({ where: { token } });
    }
    return res.status(200).json({ message: 'Logged out successfully.' });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

export const resendSignupOTP = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: 'Email is required.' });
    }
    if (!email) return res.status(400).json({ message: 'Email is required.' });
    const user = await findUserByIdentifier(email);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.isVerified) return res.status(400).json({ message: 'Account already verified.' });
    const otp = generateOTP();
    const hashedOTP = hashOTP(otp);
    await user.update({ otp: hashedOTP, otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000) });
    await sendVerificationEmail(user.userEmail, otp);
    return res.status(200).json({ message: 'OTP resent to your email.' });
  } catch (err) {
    logger.error('Resend OTP failed:', err);
    return res.status(500).json({ message: 'Failed to resend OTP.' });
  }
};