import fs from 'fs/promises';
import crypto from 'crypto';
import short from 'short-uuid';
import { validateMagicBytes } from '../../storage/fileScanner.js';
import { checkDiskSpace } from '../../storage/diskMonitor.js';
import { saveFileFromMemory } from '../../storage/fileUtils.js';

const PartnerDocument = db.PartnerDocument;

import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../../models/index.js';


import { generateOTP, hashOTP } from '../../utils/otp.js';
import { sendVerificationEmail, sendReferralInvitationEmail , sendPartnerProfileCompletionEmail } from '../../utils/sendEmail.js';

import { sendOTPSMS } from '../../utils/sms.js';
import logger from '../../utils/logger.js';
import env from '../../config/env.js';
import { Op } from 'sequelize';

const Partner = db.Partner;
const PartnerRefreshToken = db.PartnerRefreshToken;
const { User } = db;


const generateAccessToken = (partner) => {
  return jwt.sign(
    {
      partnerID: partner.partnerID,
      email: partner.email,
      emailVerified: partner.isEmailVerified,
      mobileVerified: partner.isMobileVerified,
      pwdChangedAt: partner.passwordChangedAt?.getTime() || null,
    },
    env.JWT_SECRET,
    { expiresIn: '5m' }
  );
};

const createRefreshToken = async (partnerID) => {
  const token = jwt.sign({ partnerID }, env.JWT_REFRESH_SECRET, { expiresIn: '14d' });
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  await PartnerRefreshToken.create({ token, partnerId: partnerID, expiresAt });
  return token;
};


export const register = async (req, res) => {
  let newPartner = null;
  try {
    const { userName, fullName, mobileNumber, email, password, altEmail, whatsappNumber } = req.body;


    if (!fullName || !email || !password || !userName) {
      return res.status(400).json({ message: 'Full name, email, username and password are required.' });
    }


    if (await Partner.findOne({ where: { email } })) {
      return res.status(409).json({ message: 'Email already registered.' });
    }


    if (mobileNumber && await Partner.findOne({ where: { mobileNumber } })) {
      return res.status(409).json({ message: 'Mobile number already registered.' });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const emailOtpRaw = generateOTP();
    const emailOtpHashed = hashOTP(emailOtpRaw);

    let referralCode;
    let isCodeUnique = false;
    while (!isCodeUnique) {
      referralCode = short().new().slice(0, 8).toUpperCase();
      const existingPartnerWithCode = await Partner.findOne({ where: { referralCode } });
      if (!existingPartnerWithCode) {
        isCodeUnique = true;
      }
    }
    logger.info(`Generated unique referral code for new partner ${email}: ${referralCode}`);

    newPartner = await Partner.create({
      userName,
      fullName,
      mobileNumber: mobileNumber || null,
      email,
      altEmail,
      whatsappNumber,
      password: hashedPassword,
      referralCode: referralCode,
      isEmailVerified: false,
      isMobileVerified: mobileNumber ? false : true,
      emailOtp: emailOtpHashed,
      mobileOtp: null,
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });


    await sendVerificationEmail(email, emailOtpRaw);
    logger.info(`Signup Partner Email OTP for ${email}: ${emailOtpRaw}`);

    return res.status(201).json({
      message: 'Partner registered. Email OTP sent. Please verify your email first.',
      nextStep: 'EMAIL_VERIFICATION',
      partnerId: newPartner.partnerID
    });
  } catch (err) {
    logger.error('Partner register error:', err);
    if (newPartner) {

      await Partner.destroy({ where: { partnerID: newPartner.partnerID } });
    }
    res.status(500).json({ message: 'Registration failed.' });
  }
};


export const verifyEmailOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp)
      return res.status(400).json({ message: 'Email and OTP are required.' });

    const partner = await Partner.findOne({ where: { email } });
    if (!partner) return res.status(404).json({ message: 'Partner not found.' });
    if (partner.isEmailVerified) return res.status(400).json({ message: 'Email already verified.' });

    if (partner.isOTPBlocked) 
      return res.status(403).json({ message: 'Account blocked due to multiple invalid OTP attempts. Use "Forgot Password" to unblock.' });

    if (!partner.emailOtp || partner.emailOtp !== hashOTP(otp) || new Date() > partner.otpExpiresAt) {
      let attempts = partner.failedOTPAttempts + 1;
      let updateData = { failedOTPAttempts: attempts };
      if (attempts >= 5) updateData.isOTPBlocked = true;

      await partner.update(updateData);

      if (attempts >= 5) {
        return res.status(403).json({
          message: 'Maximum OTP attempts exceeded. Account blocked. Use "Forgot Password" to unblock.',
          attemptsLeft: 0
        });
      }

      return res.status(400).json({
        message: 'Invalid or expired OTP.',
        attemptsLeft: Math.max(0, 5 - attempts)
      });
    }

    // Success: reset failed attempts
    await partner.update({
      isEmailVerified: true,
      emailOtp: null,
      otpExpiresAt: null,
      failedOTPAttempts: 0,
      isOTPBlocked: false
    });

    if (partner.mobileNumber) {
      const mobileOtpRaw = generateOTP();
      await partner.update({
        mobileOtp: hashOTP(mobileOtpRaw),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      await sendOTPSMS(partner.mobileNumber, mobileOtpRaw);
      logger.info(`Signup Partner Mobile OTP for ${partner.mobileNumber}: ${mobileOtpRaw}`);

      return res.status(200).json({
        message: 'Email verified. Mobile OTP sent. Please verify your mobile.',
        nextStep: 'MOBILE_VERIFICATION',
        identifier: partner.mobileNumber
      });
    } else {
      const accessToken = generateAccessToken(partner);
      const refreshToken = await createRefreshToken(partner.partnerID);

      return res.status(200).json({
        message: 'Email verified. Registration complete.',
        accessToken,
        refreshToken,
        nextStep: 'COMPLETE',
        partner: { isProfileComplete: partner.isProfileComplete, status: partner.status }
      });
    }
  } catch (err) {
    logger.error('Verify Email OTP error:', err);
    res.status(500).json({ message: 'Verification failed.' });
  }
};


export const verifyMobileOtp = async (req, res) => {
  try {
    const { mobileNumber, otp } = req.body;
    if (!mobileNumber || !otp) return res.status(400).json({ message: 'Mobile and OTP are required.' });

    const partner = await Partner.findOne({ where: { mobileNumber } });
    if (!partner) return res.status(404).json({ message: 'Partner not found.' });
    if (partner.isMobileVerified) return res.status(400).json({ message: 'Mobile already verified.' });
    if (partner.isOTPBlocked) return res.status(403).json({ message: 'Account blocked due to multiple invalid OTP attempts. Use "Forgot Password" to unblock.' });

    if (!partner.mobileOtp || partner.mobileOtp !== hashOTP(otp) || new Date() > partner.otpExpiresAt) {
      let attempts = partner.failedOTPAttempts + 1;
      let updateData = { failedOTPAttempts: attempts };
      if (attempts >= 5) updateData.isOTPBlocked = true;
      await partner.update(updateData);

      if (attempts >= 5) {
        return res.status(403).json({
          message: 'Maximum OTP attempts exceeded. Account blocked. Use "Forgot Password" to unblock.',
          attemptsLeft: 0
        });
      }

      return res.status(400).json({
        message: 'Invalid or expired OTP.',
        attemptsLeft: Math.max(0, 5 - attempts)
      });
    }

    // Success: reset failed attempts
    await partner.update({
      isMobileVerified: true,
      mobileOtp: null,
      otpExpiresAt: null,
      failedOTPAttempts: 0,
      isOTPBlocked: false
    });

    const accessToken = generateAccessToken(partner);
    const refreshToken = await createRefreshToken(partner.partnerID);

    return res.status(200).json({
      message: 'Mobile verified. Signup complete.',
      accessToken,
      refreshToken,
      partner: { isProfileComplete: partner.isProfileComplete, status: partner.status }
    });
  } catch (err) {
    logger.error('Verify Mobile OTP error:', err);
    res.status(500).json({ message: 'Verification failed.' });
  }
};



export const resendEmailOtp = async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: 'Email is required.' });

  try {
    const partner = await Partner.findOne({ where: { email } });
    if (!partner) return res.status(404).json({ message: 'Partner not found.' });

    if (partner.isEmailVerified)
      return res.status(400).json({ message: 'Email already verified.' });

    const otp = generateOTP();
    await partner.update({
      emailOtp: hashOTP(otp),
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    await sendVerificationEmail(email, otp);
    res.status(200).json({ message: 'New email OTP sent.' });
  } catch (err) {
    logger.error('Resend Email OTP error:', err);
    res.status(500).json({ message: 'Resend failed.' });
  }
};

export const resendMobileOtp = async (req, res) => {
  const { mobileNumber } = req.body;
  if (!mobileNumber) return res.status(400).json({ message: 'Mobile number is required.' });

  try {
    const partner = await Partner.findOne({ where: { mobileNumber } });
    if (!partner) return res.status(404).json({ message: 'Partner not found.' });


    if (!partner.mobileNumber) {
      return res.status(400).json({ message: 'This partner account does not have a mobile number.' });
    }

    if (partner.isMobileVerified)
      return res.status(400).json({ message: 'Mobile already verified.' });

    const otp = generateOTP();
    await partner.update({
      mobileOtp: hashOTP(otp),
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    await sendOTPSMS(mobileNumber, otp);
    logger.info(`Resent Partner Mobile OTP for ${mobileNumber}: ${otp}`);

    res.status(200).json({ message: 'New mobile OTP sent.' });
  } catch (err) {
    logger.error('Resend Mobile OTP error:', err);
    res.status(500).json({ message: 'Resend failed.' });
  }
};


export const login = async (req, res) => {
  const { identifier, password } = req.body;

  if (!identifier || !password) {
    return res.status(400).json({ message: 'Identifier (email / mobile / userName) and password are required.' });
  }

  try {
    const partner = await Partner.findOne({
      where: {
        [Op.or]: [
          { email: identifier },
          { mobileNumber: identifier },
          { userName: identifier }
        ]
      }
    });

    // If not found, return generic invalid to avoid enumeration
    if (!partner) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // If already blocked (either by password or OTP), stop here
    if (partner.isBlocked || partner.isOTPBlocked) {
      return res.status(403).json({ message: 'Account blocked. Please use "Forgot Password" to unblock.' });
    }

    // Validate password
    const isPasswordValid = await bcrypt.compare(password, partner.password);
    if (!isPasswordValid) {
      const previousAttempts = Number(partner.failedOTPAttempts ?? 0);
      const currentAttempts = previousAttempts + 1;

      await partner.update({ failedOTPAttempts: currentAttempts });

      if (currentAttempts >= 5) {
        await partner.update({ isBlocked: true, isOTPBlocked: true });
        logger.warn(`Partner ${partner.email} blocked due to multiple failed password attempts.`);
        return res.status(403).json({
          message: 'Account blocked after multiple failed attempts. Please use "Forgot Password" to unblock.'
        });
      }

      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // Successful password login → reset counters
    if (partner.failedOTPAttempts) {
      await partner.update({ failedOTPAttempts: 0 });
    }

    if (partner.isEmailVerified !== true) {
      const otp = generateOTP();
      await partner.update({
        emailOtp: hashOTP(otp),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      await sendVerificationEmail(partner.email, otp);
      return res.status(403).json({
        message: 'Email not verified. OTP sent to your email.',
        nextStep: 'EMAIL_VERIFICATION',
        identifier: partner.email
      });
    }

    if (partner.mobileNumber && partner.isMobileVerified !== true) {
      const mobOtp = generateOTP();
      await partner.update({
        mobileOtp: hashOTP(mobOtp),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      await sendOTPSMS(partner.mobileNumber, mobOtp);
      logger.info(`Login Partner Mobile OTP for ${partner.mobileNumber}: ${mobOtp}`);
      return res.status(403).json({
        message: 'Mobile not verified. OTP sent to your mobile.',
        nextStep: 'MOBILE_VERIFICATION',
        identifier: partner.mobileNumber
      });
    }

    const accessToken = generateAccessToken(partner);
    const refreshToken = await createRefreshToken(partner.partnerID);

    // Track last activity on successful password login
    await partner.update({ lastActivity: new Date() });

    return res.status(200).json({
      message: 'Login successful.',
      accessToken,
      refreshToken,
      partner: {
        isProfileComplete: partner.isProfileComplete,
        status: partner.status
      }
    });
  } catch (err) {
    console.error('Partner login error:', err);
    return res.status(500).json({ message: 'Login failed.' });
  }
};


export const requestLoginOtp = async (req, res) => {
  try {
    const { identifier } = req.body;
    const partner = await Partner.findOne({
      where: {
        [Op.or]: [
          { email: identifier },
          { mobileNumber: identifier },
          { userName: identifier },
        ],
      },
    });
    if (!partner) return res.status(404).json({ message: "Partner not found." });


    if (partner.isBlocked) {
      return res.status(403).json({ message: "Your account is blocked. Please contact support." });
    }

    if (!partner.isEmailVerified || !partner.isMobileVerified) {
      return res.status(403).json({
        message: 'Account not verified. Please login with password.',
      });
    }


    const otpRaw = generateOTP();
    const hashedOtp = hashOTP(otpRaw);

    await partner.update({
      emailOtp: hashedOtp,
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      lastRequestIP: req.ip,
      lastRequestUA: req.headers["user-agent"],
    });


    await sendVerificationEmail(partner.email, otpRaw);
    logger.info(`Partner login OTP for ${partner.email}: ${otpRaw}`);

    return res.status(200).json({
      message: "OTP sent to registered email.",
      nextStep: "OTP_VERIFICATION",
    });
  } catch (err) {
    logger.error("requestLoginOtp error:", err);
    return res.status(500).json({ message: "Failed to send OTP." });
  }
};


export const verifyLoginOtp = async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    const partner = await Partner.findOne({
      where: {
        [Op.or]: [
          { email: identifier },
          { mobileNumber: identifier },
          { userName: identifier },
        ],
      },
    });
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    if (partner.isBlocked) return res.status(403).json({ message: 'Your account is blocked. Please reset password to unblock.' });

    if (!partner.emailOtp || !partner.otpExpiresAt)
      return res.status(400).json({ message: "No OTP generated." });

    if (new Date() > partner.otpExpiresAt)
      return res.status(400).json({ message: "OTP expired." });

    if (partner.emailOtp !== hashOTP(otp)) {
      let attempts = partner.failedOTPAttempts + 1;
      let updateData = { failedOTPAttempts: attempts };
      if (attempts >= 5) updateData.isBlocked = true;
      await partner.update(updateData);

      return res.status(400).json({
        message: attempts >= 5 ? 'Maximum OTP attempts exceeded. Account blocked. Use "Forgot Password" to unblock.' : 'Invalid OTP.',
        attemptsLeft: Math.max(0, 5 - attempts)
      });
    }

    // Successful OTP verification
    await partner.update({ emailOtp: null, otpExpiresAt: null, failedOTPAttempts: 0 });
    // Track last activity on successful OTP login
    await partner.update({ lastActivity: new Date() });

    const accessToken = generateAccessToken(partner);
    const refreshToken = await createRefreshToken(partner.partnerID);

    return res.status(200).json({
      message: "Login successful via OTP.",
      accessToken,
      refreshToken,
      partner: { isProfileComplete: partner.isProfileComplete, status: partner.status }
    });
  } catch (err) {
    logger.error("verifyLoginOtp error:", err);
    return res.status(500).json({ message: "Login via OTP failed." });
  }
};



export const refresh = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Refresh token missing.' });
    }

    const token = authHeader.split(' ')[1];
    const record = await PartnerRefreshToken.findOne({ where: { token } });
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
      await record.destroy().catch(() => { });
      if (e.name === 'TokenExpiredError') {
        return res.status(403).json({ message: 'Refresh token expired.' });
      }
      return res.status(403).json({ message: 'Invalid refresh token.' });
    }

    const partner = await Partner.findByPk(decoded.partnerID);
    if (!partner) {
      await record.destroy().catch(() => { });
      return res.status(403).json({ message: 'Invalid refresh token.' });
    }

    const passwordChangedAt = partner.passwordChangedAt;
    if (passwordChangedAt && new Date(record.createdAt) < new Date(passwordChangedAt)) {
      await PartnerRefreshToken.destroy({ where: { partnerId: partner.partnerID } });
      return res.status(403).json({ message: 'Password changed. Please login again.' });
    }


    const newAccessToken = jwt.sign(
      {
        partnerID: partner.partnerID,
        email: partner.email,
        emailVerified: partner.isEmailVerified,
        mobileVerified: partner.isMobileVerified,
      },
      env.JWT_SECRET,
      { expiresIn: '5m' }
    );
   


    return res.status(200).json({ 
      partnerAccessToken: newAccessToken, 
      partnerRefreshToken: token 
    });
  } catch (err) {
    logger.error('Partner refresh error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

export const logout = async (req, res) => {
  try {
    const { partnerID } = req.partner; // From protectPartner middleware

    if (!partnerID) {
      return res.status(400).json({ message: 'Partner ID is required' });
    }

    // Update partner's lastLogout timestamp
    await Partner.update(
      { lastLogout: new Date() },
      { where: { partnerID } }
    );

    logger.info(`Partner ${partnerID} logged out successfully.`);

    // Optional: Destroy all refresh tokens for this partner for security
    await PartnerRefreshToken.destroy({ where: { partnerId: partnerID } });

    res.status(200).json({ message: 'Logged out successfully.' });
  } catch (err) {
    logger.error('Partner logout error:', err);
    res.status(500).json({ message: 'Logout failed.' });
  }
};

export const changePartnerPassword = async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const partner = req.partner; 

  
    const partnerWithPassword = await Partner.findByPk(partner.partnerID);
    if (!partnerWithPassword) {
      return res.status(404).json({ message: "Partner not found." });
    }

  
    const isMatch = await bcrypt.compare(oldPassword, partnerWithPassword.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Incorrect old password." });
    }

   
    const hashedPassword = await bcrypt.hash(newPassword, 12);

   
    partnerWithPassword.password = hashedPassword;
    partnerWithPassword.passwordChangedAt = new Date();
    await partnerWithPassword.save();

    res.status(200).json({ message: "Password changed successfully." });
  } catch (err) {
    logger.error(`Password change error for partner ${req.partner?.partnerID}`, err);
    res.status(500).json({ message: "Error changing password." });
  }
};


export const completeProfile = async (req, res) => {
  const partnerId = req.partner.partnerID;

  try {
    await checkDiskSpace();

    console.log('Complete Profile req.body:', req.body);
    console.log('Complete Profile req.files:', Object.keys(req.files || {}));

    if (!req.files?.panFile || !req.files?.incorporationFile) {
      return res
        .status(400)
        .json({ message: "PAN aur Incorporation file required." });
    }

    const panFileBuffer = req.files.panFile[0];
    const incFileBuffer = req.files.incorporationFile[0];

    const panPath = await saveFileFromMemory(panFileBuffer, partnerId);
    const incPath = await saveFileFromMemory(incFileBuffer, partnerId);

    try {
      await validateMagicBytes(panPath);
      await validateMagicBytes(incPath);
    } catch (scanErr) {
      await fs.unlink(panPath).catch(() => { });
      await fs.unlink(incPath).catch(() => { });
      return res
        .status(400)
        .json({ message: "Invalid or malicious file detected." });
    }

    const t = await db.sequelize.transaction();
    try {
      const partner = await Partner.findByPk(partnerId, { transaction: t });
      if (!partner) throw new Error("Partner not found.");
      if (partner.isProfileComplete)
        throw new Error("Profile already completed.");

      const {
        fullName,
        mobileNumber,
        altEmail,
        whatsappNumber,
        companyName,
        businessType,
        gstNumber,
        panNumber,
        companyWebsite,
        addressStreet,
        addressCity,
        addressState,
        addressPincode,
        country,
        tier,
      } = req.body;


      const originalMobile = partner.mobileNumber;
      const isMobileAdded = mobileNumber && mobileNumber.trim() && !originalMobile;

      console.log('Debug completeProfile:', {
        receivedMobileNumber: mobileNumber,
        originalMobile: originalMobile,
        isMobileAdded
      });

      const updateData = {
        fullName,
        altEmail,
        whatsappNumber,
        companyName,
        businessType,
        gstNumber,
        panNumber,
        companyWebsite,
        addressStreet,
        addressCity,
        addressState: country === 'India' ? addressState : null,
        addressPincode: country === 'India' ? addressPincode : null,
        country,
        tier,
        isProfileComplete: true,
        status: "Pending",
      };


      if (mobileNumber && mobileNumber.trim()) {
        updateData.mobileNumber = mobileNumber.trim();
        if (isMobileAdded) {
          updateData.isMobileVerified = false; // require verification only when newly added
        }
        console.log('Adding mobile to updateData:', mobileNumber.trim());
      }

      console.log('Final updateData:', updateData);

      await partner.update(updateData, { transaction: t });

      console.log('Debug completeProfile:', {
        receivedMobileNumber: mobileNumber,
        originalMobile: originalMobile,
        isMobileAdded
      });

      if (isMobileAdded) {
        const mobileOtpRaw = generateOTP();
        await partner.update({
          mobileOtp: hashOTP(mobileOtpRaw),
          otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        }, { transaction: t });
        await sendOTPSMS(mobileNumber, mobileOtpRaw);
        logger.info(`Signup Partner Mobile OTP for ${mobileNumber}: ${mobileOtpRaw}`);
      }


      // Update documents
      const panPrev = await db.PartnerDocument.findOne({
        where: { partnerID: partnerId, documentType: "PAN" },
        transaction: t,
      });
      if (panPrev) {
        await fs.unlink(panPrev.filePath).catch(() => { });
        await panPrev.destroy({ transaction: t });
      }
      await db.PartnerDocument.create(
        {
          partnerID: partnerId,
          documentType: "PAN",
          filePath: panPath,
          fileOriginalName: panFileBuffer.originalname,
          fileMimeType: panFileBuffer.mimetype,
        },
        { transaction: t }
      );


      const incPrev = await db.PartnerDocument.findOne({
        where: { partnerID: partnerId, documentType: "INCORPORATION" },
        transaction: t,
      });
      if (incPrev) {
        await fs.unlink(incPrev.filePath).catch(() => { });
        await incPrev.destroy({ transaction: t });
      }
      await db.PartnerDocument.create(
        {
          partnerID: partnerId,
          documentType: "INCORPORATION",
          filePath: incPath,
          fileOriginalName: incFileBuffer.originalname,
          fileMimeType: incFileBuffer.mimetype,
        },
        { transaction: t }
      );

      await t.commit();
      logger.info(`Partner ${partnerId} profile completed successfully.`);

        await sendPartnerProfileCompletionEmail(partner.userName, partner.email, partner.partnerID); 
      logger.info(`Admin notification sent for partner ${partnerId} profile completion.`);


      console.log('Final mobile addition check:', {
        isMobileAdded,
        originalMobile,
        newMobile: mobileNumber
      });

      // Check if mobile verification is needed
      if (isMobileAdded) {
        return res.status(200).json({
          message: 'Profile completed successfully.',
          nextStep: 'MOBILE_VERIFICATION',
          identifier: mobileNumber.trim()
        });
      } else {
        return res.status(200).json({
          message: 'Profile completed successfully.',
          nextStep: 'COMPLETE'
        });
      }
    } catch (err) {
      await t.rollback();
      await fs.unlink(panPath).catch(() => { });
      await fs.unlink(incPath).catch(() => { });
      return res.status(500).json({ message: err.message });
    }
  } catch (outerErr) {
    logger.error("Outer error in completeProfile", outerErr);
    return res.status(500).json({ message: outerErr.message });
  }
};



export const getMe = async (req, res) => {
  try {
    const partnerId = req.partner?.partnerID;

    if (!partnerId) {
      return res.status(401).json({ message: 'Unauthorized access.' });
    }

    //  logged-in partner/subdistributor
    const partner = await db.Partner.findByPk(partnerId, {
      attributes: [
        'partnerID', 'email', 'mobileNumber', 'userName', 'fullName',
        'status', 'isProfileComplete', 'isEmailVerified', 'isMobileVerified',
        'altEmail', 'whatsappNumber', 'tier', 'parentPartnerID'
      ]
    });

    if (!partner) {
      return res.status(404).json({ message: 'Partner not found.' });
    }


    let parentTier = null;

    if (partner.parentPartnerID) {
      const parentPartner = await db.Partner.findByPk(partner.parentPartnerID, {
        attributes: ['tier']
      });

      parentTier = parentPartner?.tier || null;
    }


    const response = {
      ...partner.dataValues,
      parentPartnerTier: parentTier
    };

    return res.json(response);

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to fetch partner profile.' });
  }
};



export const requestPartnerResetOtp = async (req, res) => {
  try {
    const { identifier } = req.body;

    if (!identifier) {
      return res.status(400).json({ message: 'Identifier is required.' });
    }

    let partner;

    if (identifier.includes('@')) {

      partner = await Partner.findOne({ where: { email: identifier } });
    } else if (/^\d{10}$/.test(identifier)) {

      partner = await Partner.findOne({ where: { mobileNumber: identifier } });
    } else {

      partner = await Partner.findOne({ where: { userName: identifier } });
    }

    if (!partner) {
      return res.status(404).json({
        message: 'Partner not found with the provided identifier.',
      });
    }

    const emailOtp = generateOTP();
    partner.partnerEmailOtp = await hashOTP(emailOtp);
    partner.partnerEmailOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);


    let message = 'OTP sent to your email.';
    if (partner.mobileNumber) {
      const mobileOtp = generateOTP();
      partner.partnerMobileOtp = await hashOTP(mobileOtp);
      partner.partnerMobileOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await sendOTPSMS(partner.mobileNumber, mobileOtp);
      logger.info(`Password Reset OTP sent to mobile: ${partner.mobileNumber}`);
    }

    await partner.save();
    await sendVerificationEmail(partner.email, emailOtp);

    logger.info(`Reset OTPs sent to partner: ${partner.email}${partner.mobileNumber ? `, ${partner.mobileNumber}` : ''}`);

    return res.status(200).json({
      message,
      hasMobile: !!partner.mobileNumber
    });
  } catch (err) {
    logger.error('requestPartnerResetOtp error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};



export const verifyPartnerOtpAndResetPassword = async (req, res) => {
  try {
    const { identifier, emailOtp, mobileOtp, newPassword } = req.body;

    if (!identifier || !emailOtp || !newPassword) {
      return res.status(400).json({ message: 'Identifier, email OTP, and new password are required.' });
    }

    let partner;

    if (identifier.includes('@')) {

      partner = await Partner.findOne({ where: { email: identifier } });
    } else if (/^\d{10}$/.test(identifier)) {

      partner = await Partner.findOne({ where: { mobileNumber: identifier } });
    } else {

      partner = await Partner.findOne({ where: { userName: identifier } });
    }


    if (!partner) return res.status(404).json({ message: 'Partner not found.' });

    const now = new Date();


    const isEmailOtpValid =
      partner.partnerEmailOtp &&
      partner.partnerEmailOtpExpiresAt &&
      now <= partner.partnerEmailOtpExpiresAt &&
      partner.partnerEmailOtp === hashOTP(emailOtp);

    if (!isEmailOtpValid) {
      return res.status(400).json({ message: 'Invalid or expired email OTP.' });
    }


    if (partner.mobileNumber) {
      if (!mobileOtp) {
        return res.status(400).json({ message: 'Mobile OTP is required for this account.' });
      }

      const isMobileOtpValid =
        partner.partnerMobileOtp &&
        partner.partnerMobileOtpExpiresAt &&
        now <= partner.partnerMobileOtpExpiresAt &&
        partner.partnerMobileOtp === hashOTP(mobileOtp);

      if (!isMobileOtpValid) {
        return res.status(400).json({ message: 'Invalid or expired mobile OTP.' });
      }
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await partner.update({
      password: hashedPassword,
      partnerEmailOtp: null,
      partnerMobileOtp: null,
      partnerEmailOtpExpiresAt: null,
      partnerMobileOtpExpiresAt: null,
      failedOTPAttempts: 0,
      isOTPBlocked: false,   // clear OTP-based block
      isBlocked: false,      // clear login-based block
      passwordChangedAt: new Date()
    });

    await PartnerRefreshToken.destroy({ where: { partnerId: partner.partnerID } });


    return res.status(200).json({ message: 'Password reset successful.' });
  } catch (err) {
    logger.error('verifyPartnerOtpAndResetPassword error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const generateReferral = async (req, res) => {
  try {
    const partnerId = req.partner.partnerID;
    const { clientEmail } = req.body;


    const existingUser = await User.findOne({ where: { userEmail: clientEmail } });
    if (existingUser && existingUser.registrationStatus === 'Completed') {
      return res.status(409).json({ message: 'This email is already registered with a verified account.' });
    }

    if (existingUser && existingUser.registrationStatus === 'Invited') {
      return res.status(200).json({ message: `An invitation has already been sent to ${clientEmail}.` });
    }

    const partner = await Partner.findByPk(partnerId);
    if (!partner || partner.status !== 'Approved') {
      return res.status(403).json({ message: 'Your partner account is not approved to generate referrals.' });
    }


    let referralCode = partner.referralCode;


    const uniquePlaceholder = `_INVITED_${short.generate()}`;

    const placeholderPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);

    await User.create({
      userEmail: clientEmail,
      partnerID: partner.partnerID,
      referral: referralCode,
      registrationStatus: 'Invited',


      userFullname: 'Invited User',
      userName: uniquePlaceholder,
      userMobile:null,
      userPassword: placeholderPassword,


      addressStreet: 'N/A',
      addressCity: 'N/A',
      addressState: 'N/A',
      addressPincode: 'N/A',
      userEmailOTPVerified: 'No',
      userMobileOTPVerified: 'No',
      isVerified: false,
    });

    logger.info(`Created preliminary 'Invited' user record for ${clientEmail} by Partner ID: ${partnerId}`);


    const registrationUrl = `${env.FRONTEND_URL}/signup?email=${encodeURIComponent(clientEmail)}&referral_code=${referralCode}`;
    const genericClientName = 'there';
    await sendReferralInvitationEmail(clientEmail, genericClientName, partner.fullName, registrationUrl);

    logger.info(`Referral invitation sent to ${clientEmail} by Partner ID: ${partnerId}`);

    return res.status(200).json({
      message: `A referral invitation and registration link has been sent to ${clientEmail}.`
    });

  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      logger.error('Placeholder collision during invite generation:', error);
      return res.status(500).json({ message: 'A temporary error occurred. Please try again.' });
    }
    logger.error('Error in generating referral invitation:', error);
    return res.status(500).json({ message: 'An internal server error occurred.' });
  }
};

//  Shadow Delete Client
export const unlinkClient = async (req, res) => {

  const t = await db.sequelize.transaction();
  try {

    const partnerId = req.partner.partnerID;

    const { clientID } = req.body;


    if (!clientID) {
      await t.rollback();
      return res.status(400).json({ message: 'Client ID is required to unlink.' });
    }


    const clientToUnlink = await User.findByPk(clientID, { transaction: t });


    if (!clientToUnlink) {
      await t.rollback();
      return res.status(404).json({ message: 'Client not found.' });
    }


    if (!clientToUnlink.partnerID) {
      await t.rollback();
      return res.status(409).json({ message: 'This client is already independent and not linked to any partner.' });
    }


    if (clientToUnlink.partnerID !== partnerId) {
      await t.rollback();
      return res.status(403).json({ message: 'Forbidden. You do not have permission to unlink this client.' });
    }


    await clientToUnlink.update({
      partnerID: null,
    }, { transaction: t });


    await t.commit();

    logger.info(`Partner ID: ${partnerId} successfully unlinked Client ID: ${clientID}.`);

    return res.status(200).json({
      message: 'Client has been successfully unlinked and is now an independent user.'
    });

  } catch (error) {

    await t.rollback();
    logger.error(`Error in unlinking client by Partner ID ${req.partner?.partnerID}:`, error);
    return res.status(500).json({ message: 'An internal server error occurred while unlinking the client.' });
  }
};



export const getReferralHistory = async (req, res) => {
  try {
    const partnerId = req.partner.partnerID;

    if (!partnerId) {
      return res.status(401).json({ message: 'Unauthorized: Partner information not found.' });
    }

    const referredUsers = await User.findAll({
      where: {
        partnerID: partnerId
      },

      attributes: [
        'userID',
        'userFullname',
        'userName',
        'userEmail',
        'isVerified',
        'registrationStatus',
        'subscriptionExpiryDate',
        'createdAt',
        'userType'
      ],
      order: [
        ['createdAt', 'DESC']
      ]
    });

    return res.status(200).json({
      message: 'Successfully retrieved referral history.',
      count: referredUsers.length,
      referrals: referredUsers
    });

  } catch (error) {
    logger.error('Error fetching referral history:', error);
    return res.status(500).json({ message: 'An internal server error occurred.' });
  }
};



export const getPartnerProfile = async (req, res) => {
  try {
    const partnerId = req.partner.partnerID;


    const partner = await Partner.findByPk(partnerId, {
      attributes: {
        exclude: ['password', 'mobileOtp', 'emailOtp',
          'otpExpiresAt', 'partnerEmailOtp',
          'partnerMobileOtp', 'partnerEmailOtpExpiresAt',
          'partnerMobileOtpExpiresAt'
        ]
      }
    });

    if (!partner) {
      return res.status(404).json({ message: 'Partner profile not found.' });
    }


    const documents = await PartnerDocument.findAll({
      where: { partnerID: partnerId },
      attributes: ['docID', 'documentType', 'fileOriginalName', 'filePath', 'createdAt']
    });


    const profileData = partner.toJSON();
    profileData.documents = documents;

    res.status(200).json(profileData);
  } catch (err) {
    logger.error('Get Partner Profile error:', err);
    res.status(500).json({ message: 'Failed to fetch partner profile.' });
  }
};

export const resendReferralInvitation = async (req, res) => {
  try {
    const partnerId = req.partner.partnerID;
    const { clientEmail } = req.body;

    const partner = await Partner.findByPk(partnerId);
    if (!partner || partner.status !== 'Approved') {
      return res.status(403).json({ message: 'Your partner account is not approved to send invitations.' });
    }

    const existingUser = await User.findOne({ where: { userEmail: clientEmail } });

    if (!existingUser || existingUser.registrationStatus !== 'Invited') {
      return res.status(404).json({ message: 'No invitation found for this email to resend.' });
    }

    let referralCode = partner.referralCode;
    if (!referralCode) {
      referralCode = short().new().slice(0, 8).toUpperCase();
      partner.referralCode = referralCode;
      await partner.save();
    }

    const registrationUrl = `${env.FRONTEND_URL}/signup?email=${encodeURIComponent(clientEmail)}&referral_code=${referralCode}`;

    const genericClientName = 'there';
    await sendReferralInvitationEmail(clientEmail, genericClientName, partner.fullName, registrationUrl);

    logger.info(`Resent referral invitation to ${clientEmail} by Partner ID: ${partnerId}`);

    return res.status(200).json({
      message: `Referral invitation email has been resent to ${clientEmail}.`
    });

  } catch (error) {
    logger.error('Error in resending referral invitation:', error);
    return res.status(500).json({ message: 'An internal server error occurred while resending invitation.' });
  }
};


export const updatePartnerProfile = async (req, res) => {
  const partnerId = req.partner.partnerID;
  let newPanPath = null;
  let newIncPath = null;
  const t = await db.sequelize.transaction();

  try {
    const partner = await Partner.findByPk(partnerId, { transaction: t });
    if (!partner) {
      await t.rollback();
      return res.status(404).json({ message: 'Partner not found.' });
    }

    const {
      fullName,
      mobileNumber,
      altEmail,
      whatsappNumber,
      companyName,
      businessType,
      gstNumber,
      panNumber,
      companyWebsite,
      addressStreet,
      addressCity,
      addressState,
      addressPincode,
      country
    } = req.body;

    const finalAddressState = country === 'India' ? addressState : null;
    const finalAddressPincode = country === 'India' ? addressPincode : null;

    let finalMobileNumber = mobileNumber;
    if (mobileNumber && mobileNumber.trim()) {

      if (mobileNumber.trim() !== partner.mobileNumber) {
        const existingPartner = await Partner.findOne({
          where: {
            mobileNumber: mobileNumber.trim(),
            partnerID: { [Op.ne]: partnerId }
          },
          transaction: t
        });

        if (existingPartner) {
          await t.rollback();
          return res.status(400).json({ message: 'Mobile number already exists for another partner.' });
        }
      }


      const isNewMobile = partner.mobileNumber !== mobileNumber.trim();
      finalMobileNumber = mobileNumber.trim();

      await partner.update({
        fullName,
        mobileNumber: finalMobileNumber,
        isMobileVerified: isNewMobile ? false : partner.isMobileVerified,
        altEmail,
        whatsappNumber,
        companyName,
        businessType,
        gstNumber,
        panNumber,
        companyWebsite,
        addressStreet,
        addressCity,
        addressState: finalAddressState,
        addressPincode: finalAddressPincode,
        country,
      }, { transaction: t });
    } else {

      finalMobileNumber = null;

      await partner.update({
        fullName,
        mobileNumber: finalMobileNumber,
        isMobileVerified: true,
        altEmail,
        whatsappNumber,
        companyName,
        businessType,
        gstNumber,
        panNumber,
        companyWebsite,
        addressStreet,
        addressCity,
        addressState: finalAddressState,
        addressPincode: finalAddressPincode,
        country,
      }, { transaction: t });
    }

    if (req.files && (req.files.panFile || req.files.incorporationFile)) {
      try {
        await checkDiskSpace();
      } catch (diskErr) {
        logger.error('Disk space check failed during profile update', diskErr);
        await t.rollback();
        return res.status(500).json({ message: 'Disk space check failed. Cannot upload new files.' });
      }
    }


    if (req.files && req.files.panFile) {
      const panFileBuffer = req.files.panFile[0];
      newPanPath = await saveFileFromMemory(panFileBuffer, partnerId);
      await validateMagicBytes(newPanPath);

      const panPrev = await PartnerDocument.findOne({ where: { partnerID: partnerId, documentType: 'PAN' }, transaction: t });
      if (panPrev) {
        await fs.unlink(panPrev.filePath).catch(err => logger.warn(`Failed to delete old PAN file for Partner ${partnerId}`, err));
        await panPrev.destroy({ transaction: t });
      }
      await PartnerDocument.create({
        partnerID: partnerId, documentType: 'PAN', filePath: newPanPath,
        fileOriginalName: panFileBuffer.originalname, fileMimeType: panFileBuffer.mimetype,
      }, { transaction: t });
    }



    if (req.files && req.files.incorporationFile) {
      const incFileBuffer = req.files.incorporationFile[0];
      newIncPath = await saveFileFromMemory(incFileBuffer, partnerId);
      await validateMagicBytes(newIncPath);

      const incPrev = await PartnerDocument.findOne({ where: { partnerID: partnerId, documentType: 'INCORPORATION' }, transaction: t });
      if (incPrev) {
        await fs.unlink(incPrev.filePath).catch(err => logger.warn(`Failed to delete old INCORPORATION file for Partner ${partnerId}`, err));
        await incPrev.destroy({ transaction: t });
      }
      await PartnerDocument.create({
        partnerID: partnerId, documentType: 'INCORPORATION', filePath: newIncPath,
        fileOriginalName: incFileBuffer.originalname, fileMimeType: incFileBuffer.mimetype,
      }, { transaction: t });
    }

    await t.commit();
    logger.info(`Partner ${partnerId} profile updated successfully.`);
    return res.status(200).json({ message: 'Profile updated successfully. It is now pending for re-approval.' });

  } catch (err) {
    await t.rollback();
    logger.error(`Profile update failed for Partner ${partnerId}`, err);


    if (newPanPath) await fs.unlink(newPanPath).catch(() => { });
    if (newIncPath) await fs.unlink(newIncPath).catch(() => { });

    if (err.message.includes('malicious file')) {
      return res.status(400).json({ message: 'Invalid or malicious file detected.' });
    }

    return res.status(500).json({ message: 'Failed to update profile.' });
  }
};