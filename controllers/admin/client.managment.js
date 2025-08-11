import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { generateOTP, hashOTP } from '../utils/otp.js';
import { sendVerificationEmail  } from '../utils/sendEmail.js';
import logger from '../utils/logger.js';
const { User } = db;

export const createClient = async (req, res) => {
  let newUser = null;
    try {
      const { userFullname, userName, userEmail, userMobile, userPassword, addressStreet, addressCity, addressState, addressPincode,  } = req.body;
  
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

export const getAllClients = async (req, res) => {
  try {
    const clients = await User.findAll({
      where: { userType: ['Single User', 'Multiple User'] },
      attributes: { exclude: ['userPassword', 'otp', 'otpExpiresAt'] }
    });
    return res.status(200).json(clients);
  } catch (err) {
    logger.error('Get All Clients Error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};

//  Accont Create --> Login -->Verify 
// Todo-Impliment