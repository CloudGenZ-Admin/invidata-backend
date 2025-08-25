import db from '../models/index.js';
import bcrypt from 'bcrypt';
import { Op } from 'sequelize';

const User = db.User;
const ProductVersion = db.ProductVersion;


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

export const login = async (req, res) => {
  try {
    const { identifier, password, userMachineAddress } = req.body;

    if (!identifier || !password || !userMachineAddress)
      return res.status(400).json({ message: 'Identifier, password, and machine address are required.' });

    const user = await findUserByIdentifier(identifier);

    if (!user || !(await bcrypt.compare(password, user.userPassword))) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

  
    if (user.userMachineAddress && user.userMachineAddress !== userMachineAddress) {
      return res.status(403).json({ message: 'User already logged in on another system.' });
    }

   
    user.userMachineAddress = userMachineAddress;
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
      order: [['createdAt', 'DESC']] // get latest version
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

    if (!userID) return res.status(400).json({ message: 'userID is required.' });

    let user = await User.findByPk(userID);

    if (!user) return res.status(404).json({ message: 'User not found.' });

   
    if (user.userType === 'Sub User') {
      user = await User.findByPk(user.parentUserID);
      if (!user) return res.status(404).json({ message: 'Parent account not found.' });
    }


    if (user.planName === 'Single UserPlan' && (!user.shareCredit || user.shareCredit === 0)) {
      return res.status(200).json({ message: 'Free User' });
    }

    const remainingCredits = (user.shareCredit || 0) - (user.usedCredit || 0);

    res.status(200).json({
      message: 'User credit info retrieved successfully.',
      userID: user.userID,
      remainingCredits
    });

  } catch (err) {
    logger.error('getUserCreditInfo error:', err);
    res.status(500).json({ message: 'Internal server error.' });
  }
};



export const deductUserCredits = async (req, res) => {
  try {
    const { userID, amount } = req.body;

    if (!userID || !amount || amount <= 0)
      return res.status(400).json({ message: 'userID and valid amount are required.' });

    let user = await User.findByPk(userID);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    if (user.userType === 'Sub User') {
      user = await User.findByPk(user.parentUserID);
      if (!user) return res.status(404).json({ message: 'Parent account not found.' });
    }

    const remainingCredits = (user.shareCredit || 0) - (user.usedCredit || 0);

    if (amount > remainingCredits) {
      return res.status(400).json({ message: 'Insufficient credits.' });
    }

    user.usedCredit += amount;
    await user.save();

    res.status(200).json({
      message: 'Credits deducted successfully.',
      userID: user.userID,
      newBalance: (user.shareCredit || 0) - (user.usedCredit || 0)
    });

  } catch (err) {
    logger.error('deductUserCredits error:', err);
    res.status(500).json({ message: 'Internal server error.' });
  }
};
