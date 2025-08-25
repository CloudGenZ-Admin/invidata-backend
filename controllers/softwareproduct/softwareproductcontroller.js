import db from '../../models/index.js';
import bcrypt from 'bcrypt';
import { Op } from 'sequelize';
import logger from '../../utils/logger.js';

const User = db.User;
const ProductVersion = db.ProductVersion;


const isPaidUser = (userType) => {
  return userType === 'Single User' || userType === 'Multiple User';
};


export const login = async (req, res) => {
  try {
    const { userEmail, userMobile, userName, password, userMachineAddress } = req.body;

    if ((!userEmail || !userMobile || !userName) && !password && !userMachineAddress) {
      return res.status(400).json({
        message: 'Email/Mobile/Username, password, and machine address are required.'
      });
    }

  
    const user = await User.findOne({
      where: {
        [Op.or]: [
          { userEmail: userEmail || null },
          { userMobile: userMobile || null },
          { userName: userName || null }
        ]
      }
    });

    if (!user || !(await bcrypt.compare(password, user.userPassword))) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

   
    if (user.userMachineAddress && user.userMachineAddress !== userMachineAddress) {
      return res.status(403).json({ message: 'User already logged in on another system.' });
    }
    if (!user.userMachineAddress) {
      user.userMachineAddress = userMachineAddress;
    }

    await user.save();

    return res.status(200).json({
      success: true,
      data: {
        userName: user.userName,
        userType: user.subscriptionStatus === 'Active' ? 'Paid' : 'Free'
      }
    });

  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const logout = async (req, res) => {
  try {
    const { userId } = req.body;

    const user = await User.findByPk(userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    user.userMachineAddress = null;
    await user.save();

    return res.status(200).json({ success: true, message: 'Logged out successfully.' });

  } catch (err) {
    console.error('Logout error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};


export const getProductVersion = async (req, res) => {
  try {
    const version = await ProductVersion.findOne({
      order: [['createdAt', 'DESC']] 
    });

    if (!version) return res.status(404).json({ message: 'Product version not found.' });

    return res.status(200).json({
      success: true,
      productVersion: version.productVersion
    });
  } catch (err) {
    console.error('Version error:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};



export const getUserCreditInfo = async (req, res) => {
  try {

    const { userID } = req.body; 

    if (!userID) {
      return res.status(400).json({ message: 'userID is required.' });
    }

    const user = await User.findByPk(userID);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

   
    if (user.userType === 'Free User') {
      return res.status(200).json({ 
        userType: 'Free',
        message: 'This is a Free User. No credits available.' 
      });
    }
    
    let creditHolder = user;

  
    if (user.userType === 'Sub User') {
      if (!user.parentUserID) {
         return res.status(404).json({ message: 'Sub User does not have a parent assigned.' });
      }
      creditHolder = await User.findByPk(user.parentUserID);
      if (!creditHolder) {
        return res.status(404).json({ message: 'Parent account not found for this Sub User.' });
      }
    }
    
   
    if (isPaidUser(creditHolder.userType)) {
        const remainingCredits = (creditHolder.shareCredit || 0) - (creditHolder.usedCredit || 0);

        return res.status(200).json({ 
          remainingCredits: remainingCredits < 0 ? 0 : remainingCredits
        });
    } else {
       
        logger.warn(`Attempt to get credits for a non-paid parent. Parent ID: ${creditHolder.userID}`);
        return res.status(400).json({ message: 'The account holding the credits is not a paid account.' });
    }

  } catch (err) {
    logger.error('getUserCreditInfo error:', err);
    res.status(500).json({ message: 'Internal server error.' });
  }
};


export const deductUserCredits = async (req, res) => {
  try {
    const { userID, amount } = req.body;

    if (!userID || !amount || isNaN(amount) || Number(amount) <= 0) {
      return res.status(400).json({ message: 'Valid userID and a positive amount are required.' });
    }

    const requestedAmount = Number(amount);
    const user = await User.findByPk(userID);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

   
    if (user.userType === 'Free User') {
      return res.status(403).json({
        userType: 'Free',
        message: 'Cannot deduct credits from a Free User account.'
       });
    }
    
    let creditHolder = user; 


    if (user.userType === 'Sub User') {
      if (!user.parentUserID) {
         return res.status(404).json({ message: 'Sub User does not have a parent assigned.' });
      }
      creditHolder = await User.findByPk(user.parentUserID);
      if (!creditHolder) {
        return res.status(404).json({ message: 'Parent account not found for this Sub User.' });
      }
        if(creditHolder){
        return res.status(403).json({
          message: 'Credits can only be deducted from the parent account, not a Sub User.'
         });
      }
    }

   
    if (!isPaidUser(creditHolder.userType)) {
        logger.warn(`Attempt to deduct credits from a non-paid account. Account ID: ${creditHolder.userID}`);
        return res.status(403).json({ message: 'Credits can only be deducted from a Paid account (Single or Multiple User).' });
    }

   
    const remainingCredits = (creditHolder.shareCredit || 0) - (creditHolder.usedCredit || 0);
    if (requestedAmount > remainingCredits) {
      return res.status(400).json({ message: 'Insufficient credits.' });
    }

  
    creditHolder.usedCredit = (creditHolder.usedCredit || 0) + requestedAmount;
    await creditHolder.save();

    
    const newBalance = (creditHolder.shareCredit || 0) - creditHolder.usedCredit;

    res.status(200).json({
      message: 'Credits deducted successfully.',
      newBalance: newBalance
    });

  } catch (err) {
    logger.error('deductUserCredits error:', err);
    res.status(500).json({ message: 'Internal server error.' });
  }
};

