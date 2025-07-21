import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../models/index.js';
import { generateOTP } from '../utils/otp.js';
import { sendVerificationEmail } from '../utils/sendEmail.js';
import logger from '../utils/logger.js';
import env from '../config/env.js';

const Partner = db.Partner;

const generateToken = (partnerID) => {
    return jwt.sign({ partnerID }, env.JWT_SECRET, { expiresIn: '1d' });
};


export const register = async (req, res) => {
    const { fullName, mobileNumber, email, password, altEmail, whatsappNumber } = req.body;

    try {
        const partnerExists = await Partner.findOne({ where: { email } });
        if (partnerExists) {
            return res.status(409).json({ message: 'Partner with this email already exists.' });
        }

        const hashedPassword = await bcrypt.hash(password, 12);
        const mobileOtp = generateOTP();
        const emailOtp = generateOTP();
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
            otpExpiresAt
        });

        
        await sendVerificationEmail(email, emailOtp);
        // await sendSmsOtp(mobileNumber, mobileOtp); // Integrate your SMS service here
        logger.info(`Partner Signup: Email OTP for ${email} is ${emailOtp}`);
        logger.info(`Partner Signup: Mobile OTP for ${mobileNumber} is ${mobileOtp}`);


        res.status(201).json({
            message: "Registration successful. Please check your email and mobile for OTPs to verify your account.",
            partnerId: newPartner.partnerID // Useful for the frontend
        });

    } catch (error) {
        logger.error('Partner registration failed:', error);
        res.status(500).json({ message: 'Server error during registration.' });
    }
};


export const verifyOtp = async (req, res) => {
    const { email, otp } = req.body;

    try {
        const partner = await Partner.findOne({ where: { email } });

        if (!partner) {
            return res.status(404).json({ message: 'Partner not found.' });
        }

        if (new Date() > partner.otpExpiresAt) {
            return res.status(400).json({ message: 'OTP has expired. Please request a new one.' });
        }

        let verified = false;
        if (partner.emailOtp === otp && !partner.isEmailVerified) {
            await partner.update({ isEmailVerified: true, emailOtp: null });
            verified = true;
        }
        
        if (partner.mobileOtp === otp && !partner.isMobileVerified) {
            await partner.update({ isMobileVerified: true, mobileOtp: null });
            verified = true;
        }

        if (!verified) {
            return res.status(400).json({ message: 'Invalid OTP.' });
        }

       
        const updatedPartner = await Partner.findByPk(partner.partnerID);
        if (updatedPartner.isEmailVerified && updatedPartner.isMobileVerified) {
             // Clear expiry date once both are verified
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
    try {
        const partner = await Partner.findOne({ where: { email } });

        if (!partner || !(await bcrypt.compare(password, partner.password))) {
            return res.status(401).json({ message: 'Invalid email or password.' });
        }

        if (!partner.isEmailVerified || !partner.isMobileVerified) {
            return res.status(403).json({ message: 'Account not fully verified. Please verify both your email and mobile number.' });
        }

        res.status(200).json({
            message: 'Login successful.',
            token: generateToken(partner.partnerID),
            partner: {
                partnerID: partner.partnerID,
                fullName: partner.fullName,
                email: partner.email,
                isProfileComplete: partner.isProfileComplete 
            }
        });

    } catch (error) {
        logger.error('Partner login failed:', error);
        res.status(500).json({ message: 'Server error during login.' });
    }
};

export const completeProfile = async (req, res) => {
  
    const partnerId = req.partner.partnerID;
    const { companyName, businessType, gstNumber, panNumber, companyWebsite, addressStreet, addressCity, addressState, addressPincode } = req.body;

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