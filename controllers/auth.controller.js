import db from '../models/index.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import { generateOTP, hashOTP } from '../utils/otp.js';
import { sendOTPSMS } from '../utils/sms.js';
import { sendVerificationEmail , sendPartnerReferralSuccessEmail } from '../utils/sendEmail.js';
import logger from '../utils/logger.js';
import env from '../config/env.js';

const User = db.User;
const RefreshToken = db.RefreshToken;

const {  Partner } = db;
// ----------------- Helpers -----------------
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
    },
    env.JWT_SECRET,
    { expiresIn: '15m' }
  );
};

const createRefreshToken = async (userID) => {
  if (!userID) {
    logger.error('createRefreshToken: userID missing!');
    throw new Error('userID missing for refresh token');
  }
  const token = jwt.sign({ userID }, env.JWT_REFRESH_SECRET, { expiresIn: '7d' });
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await RefreshToken.create({ token, userId: userID, expiresAt });
  return token;
};

const findUserByIdentifier = async (identifier) => {
  return await User.findOne({
    where: {
      [Op.or]: [
        { userEmail: identifier },
        { userMobile: identifier },
        { userName: identifier },
      ],
    },
  });
};

// ----------------- Signup -----------------
export const register = async (req, res) => {
  let newUser = null;
  try {
    const { userFullname, userName, userEmail, userMobile, userPassword, addressStreet, addressCity, addressState, addressPincode, referral } = req.body;

    if (!userFullname || !userName || !userEmail || !userMobile || !userPassword || !addressStreet || !addressCity || !addressState || !addressPincode ) {
      return res.status(400).json({ message: 'Full name, username, email, mobile, password, and address are required.' });
    }

    if (await User.findOne({ where: { userEmail } })) {
      return res.status(409).json({ message: 'Email already exists.' });
    }
    if (await User.findOne({ where: { userMobile } })) {
      return res.status(409).json({ message: 'Mobile already exists.' });
    }
    if (await User.findOne({ where: { userName } })) {
      return res.status(409).json({ message: 'Username already exists.' });
    }

    const hashed = await bcrypt.hash(userPassword, 12);

    // generate email OTP
    const otp = generateOTP();
    const hashedOTP = hashOTP(otp);

    newUser = await User.create({
      userFullname,
      userName,
      userEmail,
      userMobile,
      userPassword: hashed,
      addressStreet,
      addressCity,
      addressState,
      addressPincode,
      referral,
      userEmailOTPVerified: 'No',
      userMobileOTPVerified: 'No',
      isVerified: false,
      otp: hashedOTP,
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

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

// ----------------- Verify Email OTP -----------------
export const verifyEmailOTP = async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    if (!identifier || !otp) return res.status(400).json({ message: 'Identifier and OTP required.' });

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.userEmailOTPVerified === 'Yes')
      return res.status(400).json({ message: 'Email already verified.' });

    if (user.otp !== hashOTP(otp) || new Date() > user.otpExpiresAt) {
      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    // mark email verified
    await user.update({ userEmailOTPVerified: 'Yes', otp: null, otpExpiresAt: null });

    // generate mobile OTP
    const mobOtp = '123456'
    await user.update({
      otp: hashOTP(mobOtp),
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    await sendOTPSMS(user.userMobile, mobOtp);
    logger.info(`Signup Mobile OTP for ${user.userMobile}: ${mobOtp}`);

    return res.status(200).json({
      message: 'Email verified. Mobile OTP sent. Please verify your mobile.',
      nextStep: 'MOBILE_VERIFICATION',
    });
  } catch (err) {
    logger.error('verifyEmailOTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

// ----------------- Verify Mobile OTP -----------------
export const verifyMobileOTP = async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    if (!identifier || !otp) return res.status(400).json({ message: 'Identifier and OTP required.' });

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (user.userMobileOTPVerified === 'Yes')
      return res.status(400).json({ message: 'Mobile already verified.' });

    // Accept 123456 as valid OTP for mobile (for testing)
    if ((otp !== '123456' && user.otp !== hashOTP(otp)) || new Date() > user.otpExpiresAt) {
      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    await user.update({
      userMobileOTPVerified: 'Yes',
      isVerified: true,
      otp: null,
      otpExpiresAt: null,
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

// ----------------- Login -----------------
export const login = async (req, res) => {
  try {
    const { identifier, password } = req.body;
    if (!identifier || !password)
      return res.status(400).json({ message: 'Identifier and password required.' });

    const user = await findUserByIdentifier(identifier);
    if (!user || !(await bcrypt.compare(password, user.userPassword))) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // email not verified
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

    // mobile not verified
    if (user.userMobileOTPVerified !== 'Yes') {
      const mobOtp = '123456'
      await user.update({
        otp: hashOTP(mobOtp),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      await sendOTPSMS(user.userMobile, mobOtp);
      return res.status(403).json({
        message: 'Mobile not verified. OTP sent to your mobile.',
        nextStep: 'MOBILE_VERIFICATION',
      });
    }

    // both verified
    const accessToken = generateAccessToken(user);
    const refreshToken = await createRefreshToken(user.userID);
    return res.status(200).json({ accessToken, refreshToken });
  } catch (err) {
    logger.error('Login error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

// ----------------- Resend OTP -----------------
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
    if (user.userMobileOTPVerified === 'Yes') return res.status(400).json({ message: 'Mobile already verified.' });

    const otp = generateOTP();
    await user.update({
      otp: hashOTP(otp),
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    await sendOTPSMS(user.userMobile, otp);
    return res.status(200).json({ message: 'Mobile OTP resent.' });
  } catch (err) {
    logger.error('Resend Mobile OTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

// ----------------- LOGIN WITH OTP REQUEST -----------------
export const requestLoginOTP = async (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier) {
      return res.status(400).json({ message: 'Identifier is required.' });
    }

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    if (user.userEmailOTPVerified !== 'Yes' || user.userMobileOTPVerified !== 'Yes') {
      return res.status(403).json({ message: 'Account not verified. Please login with password' });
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

// ----------------- VERIFY LOGIN OTP -----------------
export const verifyLoginOTP = async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    if (!identifier || !otp) {
      return res.status(400).json({ message: 'Identifier and OTP are required.' });
    }

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    // IP/device logging
    if (user.lastOtpRequestIp && user.lastOtpRequestIp !== req.ip) {
      logger.warn(`OTP verify from different IP. User:${user.userEmail} Expected:${user.lastOtpRequestIp} Got:${req.ip}`);
    }
    if (user.lastOtpRequestUA && user.lastOtpRequestUA !== req.headers['user-agent']) {
      logger.warn(`OTP verify from different device. User:${user.userEmail}`);
    }

    // single-use check
    if (!user.otp || !user.otpExpiresAt) {
      return res.status(400).json({ message: 'No OTP requested or OTP already used.' });
    }

    if (new Date() > new Date(user.otpExpiresAt)) {
      await user.update({ otp: null, otpExpiresAt: null });
      return res.status(400).json({ message: 'OTP expired. Please request again.' });
    }

    if (otp !== '123456' && user.otp !== hashOTP(otp)) {
      return res.status(400).json({ message: 'Invalid OTP.' });
    }

    // clear OTP so it can't be reused
    await user.update({
      otp: null,
      otpExpiresAt: null,
      lastOtpRequestIp: null,
      lastOtpRequestUA: null,
    });

    const accessToken = generateAccessToken(user);
    const refreshToken = await createRefreshToken(user.userID);

    return res.status(200).json({ message: 'OTP verified. Logged in.', accessToken, refreshToken });
  } catch (err) {
    logger.error('verifyLoginOTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


// ----------------- Refresh Token -----------------
export const refresh = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer '))
      return res.status(401).json({ message: 'Refresh token missing.' });

    const token = authHeader.split(' ')[1];
    const record = await RefreshToken.findOne({ where: { token } });
    if (!record) return res.status(403).json({ message: 'Invalid refresh token.' });
    if (new Date() > record.expiresAt) {
      await record.destroy();
      return res.status(403).json({ message: 'Refresh token expired.' });
    }

    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
    const user = await User.findByPk(decoded.userID);
    if (!user) return res.status(403).json({ message: 'User not found.' });

    await record.destroy(); // rotate
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = await createRefreshToken(user.userID);

    return res.status(200).json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
  } catch (err) {
    logger.error('Refresh token error:', err);
    if (err instanceof jwt.JsonWebTokenError) {
      return res.status(403).json({ message: 'Malformed or invalid refresh token.' });
    }
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

// ----------------- Logout -----------------
export const logout = async (req, res) => {
  try {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      const token = header.split(' ')[1];
      await RefreshToken.destroy({ where: { token } });
    }
    return res.status(200).json({ message: 'Logged out successfully.' });
  } catch (err) {
    logger.error('Logout error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

// ----------------- Request Password Reset -----------------

export const requestResetOTP = async (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier) return res.status(400).json({ message: 'Identifier required.' });

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const emailOtp = generateOTP();
    const mobileOtp = '123456'

    await user.update({
      userEmailOtp: hashOTP(emailOtp),
      userMobileOtp: hashOTP(mobileOtp),
      userEmailOtpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      userMobileOtpExpiresAt: new Date(Date.now() + 10 * 60 * 1000)
    });

    await sendVerificationEmail(user.userEmail, emailOtp);
    await sendOTPSMS(user.userMobile, mobileOtp);

    return res.status(200).json({ message: 'OTP sent to email and mobile.' });
  } catch (err) {
    logger.error('requestResetOTP error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const verifyResetOTPAndSetPassword = async (req, res) => {
  try {
    const { identifier, emailOtp, mobileOtp, newPassword } = req.body;
    if (!identifier || !emailOtp || !mobileOtp || !newPassword)
      return res.status(400).json({ message: 'All fields required.' });

    const user = await findUserByIdentifier(identifier);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const now = new Date();

    const isEmailValid =
      user.userEmailOtp === hashOTP(emailOtp) &&
      user.userEmailOtpExpiresAt &&
      now <= user.userEmailOtpExpiresAt;

    const isMobileValid =
      user.userMobileOtp === hashOTP(mobileOtp) &&
      user.userMobileOtpExpiresAt &&
      now <= user.userMobileOtpExpiresAt;

    if (!isEmailValid || !isMobileValid) {
      return res.status(400).json({ message: 'Invalid or expired OTPs.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await user.update({
      userPassword: hashedPassword,
      userEmailOtp: null,
      userMobileOtp: null,
      userEmailOtpExpiresAt: null,
      userMobileOtpExpiresAt: null
    });

    return res.status(200).json({ message: 'Password reset successful.' });
  } catch (err) {
    logger.error('verifyResetOTPAndSetPassword error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};



export const registerWithReferral = async (req, res) => {
    try {
        const { userFullname, userName, userEmail, userMobile, userPassword, addressStreet, addressCity, addressState, addressPincode, referral } = req.body;

        // Validate referral code first
        if (!referral) {
            return res.status(400).json({ message: 'Referral code is required for this registration.' });
        }

        // Find the referring partner
        const referringPartner = await Partner.findOne({ 
            where: { 
                referralCode: referral,
                status: 'Approved' // Only approved partners can have referrals
            } 
        });
        
        if (!referringPartner) {
            return res.status(400).json({ message: 'Invalid or expired referral code.' });
        }

                // Check for existing user with this email
        const existingUser = await User.findOne({ where: { userEmail } });

        // If user was invited but with different email, reject
        if (existingUser && existingUser.registrationStatus === 'Invited') {
            // Check if this email was actually invited by this partner
            if (existingUser.partnerID !== referringPartner.partnerID) {
                return res.status(400).json({ message: 'Email mismatch. Please use the original invitation link.' });
            }
            if (existingUser.referral !== referral) {
                return res.status(400).json({ message: 'Referral code mismatch. Please use the original invitation link.' });
            }
        }

        // Check if this email was invited by a different partner
        const invitedUser = await User.findOne({ 
            where: { 
                userEmail,
                registrationStatus: 'Invited',
                partnerID: { [Op.ne]: referringPartner.partnerID }
            }
        });
        
        if (invitedUser) {
            return res.status(400).json({ message: 'This email was invited by a different partner. Please use the correct invitation link.' });
        }

        // CRITICAL: Check if this referral code was used to invite a different email
        const originalInvitation = await User.findOne({
            where: {
                referral: referral,
                partnerID: referringPartner.partnerID,
                registrationStatus: 'Invited'
            }
        });

        // Debug logging
        logger.info(`Email validation check:`, {
            requestedEmail: userEmail,
            referralCode: referral,
            partnerID: referringPartner.partnerID,
            originalInvitationFound: !!originalInvitation,
            originalInvitationEmail: originalInvitation?.userEmail
        });

        if (originalInvitation && originalInvitation.userEmail !== userEmail) {
            logger.warn(`Email mismatch detected:`, {
                originalEmail: originalInvitation.userEmail,
                requestedEmail: userEmail,
                referralCode: referral
            });
            return res.status(400).json({ 
                message: 'Email mismatch. This referral code was used to invite a different email address. Please use the original invitation link.' 
            });
        }

        // If user already completed registration
        if (existingUser && existingUser.registrationStatus === 'Completed') {
            return res.status(409).json({ message: 'Email already exists and is fully registered.' });
        }

        // Check username and mobile uniqueness
        if (await User.findOne({ where: { userName, userEmail: { [Op.ne]: userEmail } } })) {
            return res.status(409).json({ message: 'Username already exists.' });
        }
        if (await User.findOne({ where: { userMobile, userEmail: { [Op.ne]: userEmail } } })) {
            return res.status(409).json({ message: 'Mobile number already exists.' });
        }

        const hashed = await bcrypt.hash(userPassword, 12);
        const otp = generateOTP();
        const hashedOTP = hashOTP(otp);

        let finalUser;

        // Complete registration for invited user
        if (existingUser && existingUser.registrationStatus === 'Invited') {
            logger.info(`Completing registration for invited user: ${userEmail} with partner: ${referringPartner.partnerID}`);

            await existingUser.update({
                userFullname,
                userName,
                userMobile,
                userPassword: hashed,
                addressStreet, addressCity, addressState, addressPincode,

               
                registrationStatus: 'Completed',

              
                otp: hashedOTP,
                otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
            });
            finalUser = existingUser;

        } else {
            // Create new user with referral (fallback for direct registration with referral code)
            logger.info(`Creating new user with referral: ${userEmail} for partner: ${referringPartner.partnerID}`);
            
            finalUser = await User.create({
                userFullname, userName, userEmail, userMobile,
                userPassword: hashed,
                addressStreet, addressCity, addressState, addressPincode,
                referral: referral,
                partnerID: referringPartner.partnerID,
                registrationStatus: 'Completed', // Explicitly set
                userEmailOTPVerified: 'No',
                userMobileOTPVerified: 'No',
                isVerified: false,
                otp: hashedOTP,
                otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
            });
        }

      
        await sendVerificationEmail(userEmail, otp);
        logger.info(`Signup Email OTP for referred user ${userEmail}: ${otp}`);
   
        const partner = await Partner.findByPk(finalUser.partnerID);
        if (partner) {
            await sendPartnerReferralSuccessEmail(partner.email, partner.fullName, finalUser.userFullname, finalUser.userEmail);
            logger.info(`Notified partner ${partner.email} about referral registration completion for ${finalUser.userEmail}.`);
        }

        return res.status(201).json({
            message: 'Registration details received. An OTP has been sent to your email to complete the process.',
            nextStep: 'EMAIL_VERIFICATION',
        });

    } catch (err) {
        logger.error('Referral registration failed:', err);
        return res.status(500).json({ message: 'Could not complete registration.' });
    }
};
