import db from '../models/index.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import logger from '../utils/logger.js';
import { generateOTP } from '../utils/otp.js';
import { sendOTPEmail } from '../utils/sendEmail.js';

const User = db.User;

// REGISTER
export const createUser = async (req, res) => {
  try {
    const { fullname, email, password, mobile, address } = req.body;

    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      logger.warn(`Attempted duplicate registration: ${email}`);
      return res.status(409).json({ message: 'Email already registered.' });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const otp = generateOTP();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 mins
    const user = await User.create({
      fullname,
      email,
      password: hashedPassword,
      mobile,
      address,
      otp,
      otpExpiresAt,
      isVerified: false
    });

    await sendOTPEmail(email, otp);
    logger.info(`User registered (pending verification): ${email}`);

    return res.status(201).json({
      message: 'User created. OTP sent to email for verification.',
      email: user.email
    });
  } catch (err) {
    logger.error(`Register Error: ${err.stack}`);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};

// VERIFY SIGNUP OTP
export const verifySignupOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;
    const user = await User.findOne({ where: { email } });
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.isVerified) return res.status(400).json({ message: 'User already verified' });
    if (!user.otp || user.otp !== otp) {
      return res.status(401).json({ message: 'Invalid OTP' });
    }
    if (new Date() > user.otpExpiresAt) {
      return res.status(401).json({ message: 'OTP expired' });
    }
    await user.update({ isVerified: true, otp: null, otpExpiresAt: null });
    return res.status(200).json({ message: 'Email verified successfully. You can now log in.' });
  } catch (err) {
    logger.error(`Signup OTP Verify Error: ${err.stack}`);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};

// LOGIN
export const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;

    const user = await User.findOne({ where: { email } });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      logger.warn(`Failed login for ${email} from IP ${ip}`);
      return res.status(401).json({ message: 'Invalid credentials.' });
    }
    if (!user.isVerified) {
      return res.status(403).json({ message: 'Please verify your email before logging in.' });
    }

    if (user.is2FAEnabled) {
      const otp = generateOTP();
      const expiry = new Date(Date.now() + 5 * 60 * 1000); // 5 mins
      await user.update({ otp, otpExpiresAt: expiry });
      await sendOTPEmail(email, otp);

      return res.status(206).json({
        message: '2FA OTP sent to email.',
        twoFA: true
      });
    }

    const accessToken = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: process.env.ACCESS_TOKEN_EXPIRES_IN || '15m' }
    );

    const refreshToken = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN || '7d' }
    );

    res.cookie('token', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Strict',
      maxAge: 15 * 60 * 1000
    });

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Strict',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    logger.info(`User logged in: ${email} from IP ${ip}`);

    return res.status(200).json({
      message: 'Login successful.',
      user: {
        id: user.id,
        fullname: user.fullname,
        email: user.email
      }
    });
  } catch (err) {
    logger.error(`Login Error: ${err.stack}`);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};

// VERIFY OTP
export const verify2FA = async (req, res) => {
  try {
    const { email, otp } = req.body;
    const user = await User.findOne({ where: { email } });

    if (!user || !user.otp || user.otp !== otp) {
      return res.status(401).json({ message: 'Invalid OTP' });
    }

    if (new Date() > user.otpExpiresAt) {
      return res.status(401).json({ message: 'OTP expired' });
    }

    await user.update({ otp: null, otpExpiresAt: null });

    const accessToken = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: process.env.ACCESS_TOKEN_EXPIRES_IN || '15m' }
    );

    const refreshToken = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN || '7d' }
    );

    res.cookie('token', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Strict',
      maxAge: 15 * 60 * 1000
    });

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Strict',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    return res.status(200).json({
      message: '2FA verified, login successful.',
      user: {
        id: user.id,
        fullname: user.fullname,
        email: user.email
      }
    });
  } catch (err) {
    logger.error(`2FA Verify Error: ${err.stack}`);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};

// REFRESH
export const refreshTokenController = (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken;

    if (!refreshToken) return res.status(401).json({ message: 'Refresh token missing' });

    const payload = jwt.verify(refreshToken, process.env.JWT_SECRET);

    const newAccessToken = jwt.sign(
      { id: payload.id, email: payload.email },
      process.env.JWT_SECRET,
      { expiresIn: process.env.ACCESS_TOKEN_EXPIRES_IN || '15m' }
    );

    res.cookie('token', newAccessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Strict',
      maxAge: 15 * 60 * 1000
    });

    return res.status(200).json({ message: 'Access token refreshed' });
  } catch (err) {
    return res.status(401).json({ message: 'Invalid refresh token' });
  }
};

// LOGOUT
export const logoutUser = (req, res) => {
  try {
    res.clearCookie('token');
    res.clearCookie('refreshToken');
    return res.status(200).json({ message: 'Logged out successfully.' });
  } catch (err) {
    logger.error(`Logout Error: ${err.stack}`);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};
