import env from '../config/env.js';
import db from '../models/index.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import { generateOTP, hashOTP } from '../utils/otp.js';
import { sendOTPSMS } from '../utils/sms.js';
import { sendVerificationEmail, sendPartnerReferralSuccessEmail } from '../utils/sendEmail.js';
import logger from '../utils/logger.js';


const User = db.User;
const RefreshToken = db.RefreshToken;

const { Partner } = db;


const generateAccessToken = (user) => {
  if (!user.userID) {
    logger.error('generateAccessToken: user.userID missing!', { user });
    throw new Error('User ID missing for access token');
  }
  return jwt.sign(
    {
      userID: user.userID,
      userEmail: user.userEmail,
      userName: user.userName,
      emailVerified: user.userEmailOTPVerified,
      mobileVerified: user.userMobileOTPVerified,
      pwdChangedAt: user.passwordChangedAt
        ? new Date(user.passwordChangedAt).getTime()
        : 0
    },
    env.JWT_SECRET,
    { expiresIn: '5m' }
  );
};

const createRefreshToken = async (userID) => {
  if (!userID) {
    logger.error('createRefreshToken: userID missing!');
    throw new Error('userID missing for refresh token');
  }
  const token = jwt.sign({ userID }, env.JWT_REFRESH_SECRET, { expiresIn: '14d' });
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  await RefreshToken.create({ token, userId: userID, expiresAt });
  return token;
};

const findUserByIdentifier = async (identifier) => {
  const normalizedIdentifier =
    typeof identifier === 'string' ? identifier.toLowerCase() : identifier;

  return await User.findOne({
    where: {
      [Op.or]: [
        { userEmail: normalizedIdentifier },
        { userMobile: identifier },
        { userName: normalizedIdentifier },
      ],
    },
  });
};


export const register = async (req, res) => {
  let newUser = null;
  try {
    const { userFullname, userName, userEmail, userMobile, userPassword, addressStreet, addressCity, addressState, addressPincode, country, referral } = req.body;

    if (!userFullname || !userName || !userEmail || !userPassword || !addressStreet || !addressCity || !country) {
      return res.status(400).json({ message: 'Full name, username, email, password, address, and country are required.' });
    }

    if (country === 'India' && (!addressState || !addressPincode)) {
      return res.status(400).json({ message: 'State and Pincode are required for India.' });
    }

    const normalizedUserFullname = userFullname.toLowerCase();
    const normalizedUserName = userName.toLowerCase();
    const normalizedUserEmail = userEmail.toLowerCase();

    if (await User.findOne({ where: { userEmail: normalizedUserEmail } })) {
      return res.status(409).json({ message: 'Email already exists.' });
    }
    // Only check mobile uniqueness if mobile is provided
    if (userMobile && await User.findOne({ where: { userMobile } })) {
      return res.status(409).json({ message: 'Mobile already exists.' });
    }
    if (await User.findOne({ where: { userName: normalizedUserName } })) {
      return res.status(409).json({ message: 'Username already exists.' });
    }

    const hashed = await bcrypt.hash(userPassword, 12);

    const otp = generateOTP();
    const hashedOTP = hashOTP(otp);

    const userData = {
      userFullname: normalizedUserFullname,
      userName: normalizedUserName,
      userEmail: normalizedUserEmail,
      userMobile: userMobile || null,
      userPassword: hashed,
      addressStreet,
      addressCity,
      addressState: country === 'India' ? addressState : null,
      addressPincode: country === 'India' ? addressPincode : null,
      addressCountry: country,
      referral,
      userEmailOTPVerified: 'No',
      userMobileOTPVerified: userMobile ? 'No' : 'Yes',
      isVerified: false,
      otp: hashedOTP,
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    };

    newUser = await User.create(userData);

    await sendVerificationEmail(userEmail, otp);
    logger.info(`Signup Email OTP for ${userEmail}: ${otp}`);

    return res.status(201).json({
      message: 'User created. Email OTP sent. Please verify your email.',
      nextStep: 'EMAIL_VERIFICATION',
    });
  } catch (err) {
    logger.error('Registration failed:', err);
    if (newUser) {
      await User.destroy({ where: { userID: newUser.userID } });
    }
    return res.status(500).json({ message: 'Could not register user.' });
  }
};


export const verifyEmailOTP = async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    if (!identifier || !otp) return res.status(400).json({ message: 'Identifier and OTP required.' });

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.userEmailOTPVerified === 'Yes')
      return res.status(400).json({ message: 'Email already verified.' });

    if (user.isBlocked)
      return res.status(403).json({ message: 'Account blocked. Please use "Forgot Password" to unblock.' });

    // ---- Failed OTP handling ----
    if (user.otp !== hashOTP(otp) || new Date() > user.otpExpiresAt) {
      await user.increment('failedOTPAttempts');
      await user.update({ lastFailedOTPAt: new Date() });

      if (user.failedOTPAttempts + 1 >= 5) {
        await user.update({ isBlocked: true });
        logger.warn(`User ${user.userEmail} blocked due to multiple failed email OTP attempts.`);
        return res.status(403).json({
          message: 'Account blocked after multiple failed OTP attempts. Please use "Forgot Password" to unblock.'
        });
      }

      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    // OTP correct → reset counter
    await user.update({
      userEmailOTPVerified: 'Yes',
      otp: null,
      otpExpiresAt: null,
      failedOTPAttempts: 0,
      lastFailedOTPAt: null
    });

    if (user.userMobile) {
      const mobOtp = generateOTP();
      await user.update({
        userMobileOtp: hashOTP(mobOtp),
        userMobileOtpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      await sendOTPSMS(user.userMobile, mobOtp);
      logger.info(`Signup Mobile OTP for ${user.userMobile}: ${mobOtp}`);

      return res.status(200).json({
        message: 'Email verified. Mobile OTP sent. Please verify your mobile.',
        nextStep: 'MOBILE_VERIFICATION',
      });
    } else {
      await user.update({ isVerified: true });
      
      // Activate Free Trial from SystemConfig
      const SystemConfig = db.SystemConfig;
      const config = await SystemConfig.findOne();
      const trialDays = config?.freeTrialDays || 15;
      const trialCredits = config?.freeTrialCredits || 10;
      
      const trialExpiryDate = new Date();
      trialExpiryDate.setDate(trialExpiryDate.getDate() + trialDays);
      
      await user.update({
        subscriptionExpiryDate: trialExpiryDate,
        subscriptionStatus: 'Active',
        shareCredit: trialCredits,
        planName: 'Free Trial Plan',
        userType: 'Single User',
        maxSubUser: 1
      });
      
      logger.info(`Free trial activated for user ${user.userEmail}: ${trialDays} days, ${trialCredits} credits`);

      const accessToken = generateAccessToken(user);
      const refreshToken = await createRefreshToken(user.userID);

      return res.status(200).json({
        message: 'Email verified. Signup complete.',
        accessToken,
        refreshToken,
        nextStep: 'COMPLETE',
      });
    }
  } catch (err) {
    logger.error('verifyEmailOTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

export const verifyMobileOTP = async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    if (!identifier || !otp)
      return res.status(400).json({ message: 'Identifier and OTP required.' });

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    if (!user.userMobile)
      return res.status(400).json({ message: 'No mobile number registered for this user.' });

    if (user.userMobileOTPVerified === 'Yes')
      return res.status(400).json({ message: 'Mobile already verified.' });

    if (user.isBlocked)
      return res.status(403).json({ message: 'Account blocked. Please use "Forgot Password" to unblock.' });

    const now = new Date();
    if (!user.userMobileOtp || !user.userMobileOtpExpiresAt || now > user.userMobileOtpExpiresAt) {
      return res.status(400).json({ message: 'OTP expired. Please request a new one.' });
    }

    // ---- Failed OTP handling ----
    if (user.userMobileOtp !== hashOTP(otp)) {
      await user.increment('failedOTPAttempts');
      await user.update({ lastFailedOTPAt: new Date() });

      if (user.failedOTPAttempts + 1 >= 5) {
        await user.update({ isBlocked: true });
        logger.warn(`User ${user.userEmail} blocked due to multiple failed mobile OTP attempts.`);
        return res.status(403).json({
          message: 'Account blocked after multiple failed OTP attempts. Please use "Forgot Password" to unblock.'
        });
      }

      return res.status(400).json({ message: 'Invalid OTP.' });
    }

    // OTP correct → reset counter
    await user.update({
      userMobileOTPVerified: 'Yes',
      isVerified: true,
      userMobileOtp: null,
      userMobileOtpExpiresAt: null,
      failedOTPAttempts: 0,
      lastFailedOTPAt: null
    });

    const accessToken = generateAccessToken(user);
    const refreshToken = await createRefreshToken(user.userID);

    return res.status(200).json({
      message: 'Mobile verified. Signup complete.',
      accessToken,
      refreshToken,
    });
  } catch (err) {
    logger.error('verifyMobileOTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};



export const login = async (req, res) => {
  try {
    const { identifier, password } = req.body;
    if (!identifier || !password)
      return res.status(400).json({ message: 'Identifier and password required.' });

    const user = await findUserByIdentifier(identifier);

    // If user not found, return generic invalid to avoid user enumeration
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // If already blocked, stop here
    if (user.isBlocked) {
      return res.status(403).json({ message: 'Account blocked. Please use "Forgot Password" to unblock.' });
    }

    if (user.userType === 'Sub User' && user.isBlocked) {
      return res.status(403).json({ message: 'Your account has been blocked by the owner.' });
    }

    // Validate password
    const isPasswordValid = await bcrypt.compare(password, user.userPassword);
    if (!isPasswordValid) {
      // Compute current attempts (handle nulls) before increment
      const previousAttempts = Number(user.failedOTPAttempts ?? 0);
      const currentAttempts = previousAttempts + 1;

      // Persist increment and timestamp
      await user.increment('failedOTPAttempts');
      await user.update({ lastFailedOTPAt: new Date() });

      if (currentAttempts >= 5) {
        await user.update({ isBlocked: true });
        logger.warn(`User ${user.userEmail} blocked due to multiple failed password attempts.`);
        return res.status(403).json({
          message: 'Account blocked after multiple failed attempts. Please use "Forgot Password" to unblock.'
        });
      }

      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // Successful password login → reset counters
    await user.update({ failedOTPAttempts: 0, lastFailedOTPAt: null });

    if (user.userEmailOTPVerified !== 'Yes') {
      const otp = generateOTP();
      await user.update({
        otp: hashOTP(otp),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      await sendVerificationEmail(user.userEmail, otp);
      return res.status(403).json({
        message: 'Email not verified. OTP sent to your email.',
        nextStep: 'EMAIL_VERIFICATION',
      });
    }

    // Only check mobile verification if user has a mobile number
    if (user.userMobile && user.userMobileOTPVerified !== 'Yes') {
      const mobOtp = generateOTP();
      await user.update({
        otp: hashOTP(mobOtp),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      await sendOTPSMS(user.userMobile, mobOtp);
      logger.info(`Login Mobile OTP for ${user.userMobile}: ${mobOtp}`);

      return res.status(403).json({
        message: 'Mobile not verified. OTP sent to your mobile.',
        nextStep: 'MOBILE_VERIFICATION',
      });
    }

    const accessToken = generateAccessToken(user);
    const refreshToken = await createRefreshToken(user.userID);

    // Update last activity on successful password login
    await user.update({ fromSoftware: false });
    await user.update({ lastActivity: new Date() });

    return res.status(200).json({ accessToken, refreshToken });
  } catch (err) {
    logger.error('Login error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const resendEmailOTP = async (req, res) => {
  try {
    const { identifier } = req.body;
    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.userEmailOTPVerified === 'Yes') return res.status(400).json({ message: 'Email already verified.' });

    const otp = generateOTP();
    await user.update({
      otp: hashOTP(otp),
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    await sendVerificationEmail(user.userEmail, otp);
    return res.status(200).json({ message: 'Email OTP resent.' });
  } catch (err) {
    logger.error('Resend Email OTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

export const resendMobileOTP = async (req, res) => {
  try {
    const { identifier } = req.body;
    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (!user.userMobile) return res.status(400).json({ message: 'User has no mobile number registered.' });
    if (user.userMobileOTPVerified === 'Yes') return res.status(400).json({ message: 'Mobile already verified.' });

    const otp = generateOTP();
    await user.update({
      userMobileOtp: hashOTP(otp),
      userMobileOtpExpiresAt: new Date(Date.now() + 10 * 60 * 1000), 
    });

    await sendOTPSMS(user.userMobile, otp);
    logger.info(`Resent Mobile OTP for ${user.userMobile}: ${otp}`);

    return res.status(200).json({ message: 'Mobile OTP resent.' });
  } catch (err) {
    logger.error('Resend Mobile OTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const requestLoginOTP = async (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier) {
      return res.status(400).json({ message: 'Identifier is required.' });
    }

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });


    const emailVerified = user.userEmailOTPVerified === 'Yes';
    const mobileVerified = user.userMobile ? user.userMobileOTPVerified === 'Yes' : true;

    if (!emailVerified || !mobileVerified) {
      return res.status(403).json({ message: 'Account not verified. Please login with password' });
    }


    if (user.isBlocked) {
      return res.status(403).json({ message: "Your account is blocked. Please contact support." });
    }

    const otp = generateOTP();
    const hashed = hashOTP(otp);

    await user.update({
      otp: hashed,
      otpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
      lastOtpRequestIp: req.ip,
      lastOtpRequestUA: req.headers['user-agent'],
    });

    await sendVerificationEmail(user.userEmail, otp);
    logger.info(`Login OTP for ${user.userEmail}: ${otp} | IP:${req.ip} | UA:${req.headers['user-agent']}`);

    return res.status(200).json({ message: 'OTP sent to your email.' });
  } catch (err) {
    logger.error('requestLoginOTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const verifyLoginOTP = async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    if (!identifier || !otp) {
      return res.status(400).json({ message: 'Identifier and OTP are required.' });
    }

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    if (user.lastOtpRequestIp && user.lastOtpRequestIp !== req.ip) {
      logger.warn(`OTP verify from different IP. User:${user.userEmail} Expected:${user.lastOtpRequestIp} Got:${req.ip}`);
    }
    if (user.lastOtpRequestUA && user.lastOtpRequestUA !== req.headers['user-agent']) {
      logger.warn(`OTP verify from different device. User:${user.userEmail}`);
    }

    if (!user.otp || !user.otpExpiresAt) {
      return res.status(400).json({ message: 'No OTP requested or OTP already used.' });
    }

    if (new Date() > new Date(user.otpExpiresAt)) {
      await user.update({ otp: null, otpExpiresAt: null });
      return res.status(400).json({ message: 'OTP expired. Please request again.' });
    }

    if (user.isBlocked) {
      return res.status(403).json({ message: 'Your account is blocked. Please contact support.' });
    }

    // ---- Failed OTP handling ----
    if (user.otp !== hashOTP(otp)) {
      await user.increment('failedOTPAttempts');
      await user.update({ lastFailedOTPAt: new Date() });

      if (user.failedOTPAttempts + 1 >= 5) {
        await user.update({ isBlocked: true });
        logger.warn(`User ${user.userEmail} blocked due to multiple failed login OTP attempts.`);
        return res.status(403).json({
          message: 'Account blocked after multiple failed OTP attempts. Please use "Forgot Password" to unblock.'
        });
      }

      return res.status(400).json({ message: 'Invalid OTP.' });
    }

    // OTP correct → reset counter
    await user.update({
      otp: null,
      otpExpiresAt: null,
      lastOtpRequestIp: null,
      lastOtpRequestUA: null,
      failedOTPAttempts: 0,
      lastFailedOTPAt: null
    });

    // Mark activity on successful OTP login
    await user.update({ lastActivity: new Date() });

    const accessToken = generateAccessToken(user);
    const refreshToken = await createRefreshToken(user.userID);

    return res.status(200).json({ message: 'OTP verified. Logged in.', accessToken, refreshToken });
  } catch (err) {
    logger.error('verifyLoginOTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const refresh = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Refresh token missing.' });
    }

    const token = authHeader.split(' ')[1];


    const record = await RefreshToken.findOne({ where: { token } });
    if (!record) {
      return res.status(403).json({ message: 'Invalid refresh token.' });
    }


    if (new Date() > record.expiresAt) {
      await record.destroy();
      return res.status(403).json({ message: 'Refresh token expired.' });
    }


    let decoded;
    try {
      decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
    } catch (e) {
      await record.destroy();
      return res.status(403).json({ message: 'Invalid refresh token.' });
    }

    
    const user = await User.findByPk(decoded.userID);
    if (!user) {
      await record.destroy();
      return res.status(403).json({ message: 'Invalid refresh token.' });
    }

    const passwordChangedAt = user.passwordChangedAt;
    if (passwordChangedAt && new Date(record.createdAt) < new Date(passwordChangedAt)) {
      await RefreshToken.destroy({ where: { userId: user.userID } });
      return res.status(403).json({ message: 'Password changed. Please login again.' });
    }

    const newAccessToken = jwt.sign(
      {
        userID: user.userID,
        userEmail: user.userEmail,
        userName: user.userName,
        emailVerified: user.userEmailOTPVerified,
        mobileVerified: user.userMobileOTPVerified,
        pwdChangedAt: user.passwordChangedAt ? new Date(user.passwordChangedAt).getTime() : 0
      },
      env.JWT_SECRET,
      { expiresIn: '5m' }
    );


    return res.status(200).json({ accessToken: newAccessToken, refreshToken: token });
  } catch (err) {
    logger.error('Refresh token error:', err);
    return res.status(403).json({ message: 'Invalid refresh token.' });
  }
};


export const logout = async (req, res) => {
  try {
    const { userID } = req.user; // From verifyAccessToken middleware

    if (!userID) {
      return res.status(400).json({ message: 'User ID is required' });
    }

    // Update user's lastLogout timestamp
    await User.update(
      { lastLogout: new Date() },
      { where: { userID } }
    );

    logger.info(`User ${userID} logged out successfully.`);

    // Optional: Destroy all refresh tokens for this user for security
    await RefreshToken.destroy({ where: { userID } });

    return res.status(200).json({ message: 'Logged out successfully.' });
  } catch (err) {
    logger.error('Logout error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const requestResetOTP = async (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier) return res.status(400).json({ message: 'Identifier required.' });

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    if (user.userType === 'Sub User') {
      return res.status(403).json({ message: 'Sub Users cannot reset password.' });
    }

    const emailOtp = generateOTP();

    // Only generate mobile OTP if user has mobile number
    const updateData = {
      userEmailOtp: hashOTP(emailOtp),
      userEmailOtpExpiresAt: new Date(Date.now() + 10 * 60 * 1000)
    };

    let message = 'OTP sent to your email.';

    if (user.userMobile) {
      const mobileOtp = generateOTP();
      updateData.userMobileOtp = hashOTP(mobileOtp);
      updateData.userMobileOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await sendOTPSMS(user.userMobile, mobileOtp);
      logger.info(`Password Reset Mobile OTP for ${user.userMobile}: ${mobileOtp}`);
      message = 'OTP sent to email and mobile.';
    }


    await user.update(updateData);
    await sendVerificationEmail(user.userEmail, emailOtp);

    return res.status(200).json({
      message,
      hasMobile: !!user.userMobile
    });
  } catch (err) {
    logger.error('requestResetOTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const verifyResetOTPAndSetPassword = async (req, res) => {
  try {
    const { identifier, emailOtp, mobileOtp, newPassword } = req.body;
    if (!identifier || !emailOtp || !newPassword)
      return res.status(400).json({ message: 'Identifier, email OTP, and new password are required.' });

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const now = new Date();

    // Always validate email OTP
    const isEmailValid =
      user.userEmailOtp === hashOTP(emailOtp) &&
      user.userEmailOtpExpiresAt &&
      now <= user.userEmailOtpExpiresAt;

    if (!isEmailValid) {
      return res.status(400).json({ message: 'Invalid or expired email OTP.' });
    }

    // Only validate mobile OTP if user has mobile number
    if (user.userMobile) {
      if (!mobileOtp) {
        return res.status(400).json({ message: 'Mobile OTP is required for this account.' });
      }

      const isMobileValid =
        user.userMobileOtp === hashOTP(mobileOtp) &&
        user.userMobileOtpExpiresAt &&
        now <= user.userMobileOtpExpiresAt;

      if (!isMobileValid) {
        return res.status(400).json({ message: 'Invalid or expired mobile OTP.' });
      }
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await user.update({
      userPassword: hashedPassword,
      passwordChangedAt: new Date(),
      userEmailOtp: null,
      userMobileOtp: null,
      userEmailOtpExpiresAt: null,
      userMobileOtpExpiresAt: null,
      // Unblock and reset counters after successful reset
      isBlocked: false,
      failedOTPAttempts: 0,
      lastFailedOTPAt: null
    });

    await RefreshToken.destroy({ where: { userId: user.userID } });

    return res.status(200).json({ message: 'Password reset successful.' });
  } catch (err) {
    logger.error('verifyResetOTPAndSetPassword error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};



export const registerWithReferral = async (req, res) => {
  try {
    const {
      userFullname,
      userName,
      userEmail,
      userMobile,
      userPassword,
      addressStreet,
      addressCity,
      addressState,
      addressPincode,
      country,
      referral
    } = req.body;

    if (!referral) {
      return res.status(400).json({ message: 'Referral code is required for this registration.' });
    }

    const normalizedUserFullname = userFullname.toLowerCase();
    const normalizedUserName = userName.toLowerCase();
    const normalizedUserEmail = userEmail.toLowerCase();

    const referringPartner = await Partner.findOne({
      where: { referralCode: referral, status: 'Approved' }
    });

    if (!referringPartner) {
      return res.status(400).json({ message: 'Invalid or expired referral code.' });
    }

    const existingUser = await User.findOne({ where: { userEmail: normalizedUserEmail } });

    if (existingUser && existingUser.registrationStatus === 'Invited') {
      if (existingUser.partnerID !== referringPartner.partnerID) {
        return res.status(400).json({ message: 'Email mismatch. Please use the original invitation link.' });
      }
      if (existingUser.referral !== referral) {
        return res.status(400).json({ message: 'Referral code mismatch. Please use the original invitation link.' });
      }
    }

    const invitedUser = await User.findOne({
      where: {
        userEmail: normalizedUserEmail,
        registrationStatus: 'Invited',
        partnerID: { [Op.ne]: referringPartner.partnerID }
      }
    });

    if (invitedUser) {
      return res.status(400).json({ message: 'This email was invited by a different partner. Please use the correct invitation link.' });
    }

    const originalInvitation = await User.findOne({
      where: {
        referral: referral,
        partnerID: referringPartner.partnerID,
        registrationStatus: 'Invited'
      }
    });

    logger.info(`Email validation check:`, {
      requestedEmail: userEmail,
      referralCode: referral,
      partnerID: referringPartner.partnerID,
      originalInvitationFound: !!originalInvitation,
      originalInvitationEmail: originalInvitation?.userEmail
    });

    if (
      originalInvitation &&
      originalInvitation.userEmail &&
      originalInvitation.userEmail.toLowerCase() !== normalizedUserEmail
    ) {
      logger.warn(`Email mismatch detected:`, {
        originalEmail: originalInvitation.userEmail,
        requestedEmail: userEmail,
        referralCode: referral
      });
      return res.status(400).json({
        message: 'Email mismatch. This referral code was used to invite a different email address. Please use the original invitation link.'
      });
    }

    if (existingUser && existingUser.registrationStatus === 'Completed') {
      return res.status(409).json({ message: 'Email already exists and is fully registered.' });
    }

    if (
      await User.findOne({
        where: { userName: normalizedUserName, userEmail: { [Op.ne]: normalizedUserEmail } }
      })
    ) {
      return res.status(409).json({ message: 'Username already exists.' });
    }

    if (userMobile) {
      if (
        await User.findOne({
          where: { userMobile, userEmail: { [Op.ne]: normalizedUserEmail } }
        })
      ) {
        return res.status(409).json({ message: 'Mobile number already exists.' });
      }
    }

    const hashed = await bcrypt.hash(userPassword, 12);
    const otp = generateOTP();
    const hashedOTP = hashOTP(otp);

    let finalUser;

    if (existingUser && existingUser.registrationStatus === 'Invited') {
      logger.info(
        `Completing registration for invited user: ${userEmail} with partner: ${referringPartner.partnerID}`
      );

      const updateData = {
        userFullname: normalizedUserFullname,
        userName: normalizedUserName,
        userPassword: hashed,
        addressStreet,
        addressCity,
        addressState: country === 'India' ? addressState : null,
        addressPincode: country === 'India' ? addressPincode : null,
        addressCountry: country,
        registrationStatus: 'Completed',
        otp: hashedOTP,
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000)
      };

      if (userMobile) updateData.userMobile = userMobile;

      await existingUser.update(updateData);
      finalUser = existingUser;

    } else {
      logger.info(
        `Creating new user with referral: ${userEmail} for partner: ${referringPartner.partnerID}`
      );

      const createData = {
        userFullname: normalizedUserFullname,
        userName: normalizedUserName,
        userEmail: normalizedUserEmail,
        userPassword: hashed,
        addressStreet,
        addressCity,
        addressState: country === 'India' ? addressState : null,
        addressPincode: country === 'India' ? addressPincode : null,
        addressCountry: country,
        referral,
        partnerID: referringPartner.partnerID,
        registrationStatus: 'Completed',
        userEmailOTPVerified: 'No',
        userMobileOTPVerified: 'No',
        isVerified: false,
        otp: hashedOTP,
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000)
      };

      if (userMobile) createData.userMobile = userMobile;

      finalUser = await User.create(createData);
    }

    await sendVerificationEmail(userEmail, otp);
    logger.info(`Signup Email OTP for referred user ${userEmail}: ${otp}`);

    const partner = await Partner.findByPk(finalUser.partnerID);
    if (partner) {
      await sendPartnerReferralSuccessEmail(
        partner.email,
        partner.fullName,
        finalUser.userFullname,
        finalUser.userEmail
      );
      logger.info(
        `Notified partner ${partner.email} about referral registration completion for ${finalUser.userEmail}.`
      );
    }

    return res.status(201).json({
      message: 'Registration details received. An OTP has been sent to your email to complete the process.',
      nextStep: 'EMAIL_VERIFICATION'
    });

  } catch (err) {
    logger.error('Referral registration failed:', err);
    return res.status(500).json({ message: 'Could not complete registration.' });
  }
};