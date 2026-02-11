import db from '../../models/index.js';
import bcrypt from 'bcrypt';
import { Op } from 'sequelize';
import logger from '../../utils/logger.js';

const User = db.User;
const ProductVersion = db.ProductVersion;

const isPaidUser = (subscriptionExpiryDate) => {
  if (!subscriptionExpiryDate) return false;
  const expiry = new Date(subscriptionExpiryDate);
  const now = new Date();
  return !isNaN(expiry.getTime()) && expiry >= now;
};


export const login = async (req, res) => {
  try {
    const { loginId, password, userMachineAddress } = req.body;
    if (!loginId || !password || !userMachineAddress) {
      return res.status(400).json({
        success:false,
        message: "Login id, password, and machine address are required."
      });
    }

    const user = await User.findOne({
      where: {
        [Op.or]: [
          { userEmail: loginId },
          { userMobile: loginId },
          { userName: loginId }
        ]
      }
    });

    if (!user || !(await bcrypt.compare(password, user.userPassword))) {
      return res.status(401).json({ success:false, message: "Invalid credentials." });
    }

     
    if (user.userMachineAddress) {
      if (user.userMachineAddress !== userMachineAddress) {
       
        return res.status(403).json({ success:false , message: "User already logged in on another system." });
      }
    }

    user.userMachineAddress = userMachineAddress;
    user.lastActivity = new Date();
    user.fromSoftware = true;
    await user.save();

    const paid = isPaidUser(user.subscriptionExpiryDate);

    return res.status(200).json({
      success: true,
      data: {
        userName: user.userName,
        userEmail:user.userEmail,
        userMobile:user.userMobile,
        userID:user.userID,
        userType: paid ? "Paid" : "Free",
        subscriptionExpiryDate: user.subscriptionExpiryDate,
        userPlan:user.userType,
      }
    });
  } catch (err) {
    logger.error("Login error:", err);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const logout = async (req, res) => {
  try {
    const { userID } = req.body;
    if (!userID) return res.status(400).json({ message: "userName is required." });

    const user = await User.findOne({
      where: { [Op.or]: [{ userID: userID }] }
    });

    if (!user) return res.status(404).json({ message: "User not found." });

    user.userMachineAddress = null;
    user.lastLogout = new Date();
    await user.save();

    return res.status(200).json({ success: true, message: "Logged out successfully." });
  } catch (err) {
    logger.error("Logout error:", err);
     return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const validateUserEmail = async (req, res) => {
  try {
    const { userEmail } = req.body;

    if (!userEmail) {
      return res.status(400).json({
        success: false,
        message: "userEmail is required."
      });
    }

    const user = await User.findOne({ where: { userEmail } });


    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Invalid UserEmail."
      });
    }

    const paid = isPaidUser(user.subscriptionExpiryDate);

    return res.status(200).json({
      success: true,
      message: "Valid UserEmail.",
      data: {
        userName: user.userName,
        userEmail: user.userEmail,
        userMobile: user.userMobile,
        userID: user.userID,
        userType: paid ? "Paid" : "Free",
        subscriptionExpiryDate: user.subscriptionExpiryDate,
        userPlan: user.userType,
      }
    });
  } catch (err) {
    logger.error("validateUserEmail error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error."
    });
  }
};


export const getProductVersion = async (req, res) => {
  try {
    const version = await ProductVersion.findOne({ order: [['createdAt', 'DESC']] });
    if (!version) return res.status(404).json({ message: 'Product version not found.' });

    return res.status(200).json({ success: true, productVersion: version.productVersion });
  } catch (err) {
    logger.error('Version error:', err);
     return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
};


export const getUserCreditInfo = async (req, res) => {
  try {
    const { userName } = req.body;
    if (!userName) return res.status(400).json({ success: false, message: "userName is required." });

    const user = await User.findOne({
      where: { [Op.or]: [{ userEmail: userName }, { userMobile: userName }, { userName: userName }] }
    });

    if (!user) return res.status(404).json({ success: false, message: "User not found." });


    if (user.userType === "Free User") {
      return res.status(200).json({  success: true, userType: "Free", message: "No credits available." });
    }

    let creditHolder = user;
    if (user.userType === "Sub User") {

      if (!user.parentUserID) return res.status(404).json({  success: false, message: "Sub User does not have a parent assigned." });

      creditHolder = await User.findByPk(user.parentUserID);
      
      if (!creditHolder) return res.status(404).json({  success: false, message: "Parent account not found for this Sub User." });
    }

    if (!isPaidUser(creditHolder.subscriptionExpiryDate)) {
      return res.status(400).json({ message: "The account holding the credits is not a paid account." });
    }

    const remainingCredits = Math.max((creditHolder.shareCredit || 0) - (creditHolder.usedCredit || 0), 0);

    return res.status(200).json({  success: true, remainingCredits });
  } catch (err) {
    logger.error("getUserCreditInfo error:", err);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};


export const deductUserCredits = async (req, res) => {
  try {

    const result = await db.sequelize.transaction(async (transaction) => {

      const { userName, amount } = req.body;
      if (!userName || !amount || isNaN(amount) || Number(amount) <= 0) {
        throw { status: 400, message: "Valid userName and positive amount are required." };
      }

      const requestedAmount = Number(amount);

      const user = await User.findOne({
        where: { [Op.or]: [{ userEmail: userName }, { userMobile: userName }, { userName: userName }] },
        transaction
      });

      if (!user) throw { status: 404, message: "User not found." };
      if (user.userType === "Free User") throw { status: 403, message: "Cannot deduct credits from a Free User account." };

      let creditHolder = user;
      if (user.userType === "Sub User") {
        if (!user.parentUserID)
          throw { status: 404, message: "Sub User does not have a parent assigned." };
        creditHolder = await User.findByPk(user.parentUserID, { transaction });
        if (!creditHolder)
          throw { status: 404, message: "Parent account not found for this Sub User." };
      }

      if (!isPaidUser(creditHolder.subscriptionExpiryDate))
        throw { status: 403, message: "Credits can only be deducted from a Paid account." };

      const remainingCredits = (creditHolder.shareCredit || 0) - (creditHolder.usedCredit || 0);
      if (requestedAmount > remainingCredits) throw { status: 400, message: "Insufficient credits." };

      creditHolder.usedCredit += requestedAmount;
      await creditHolder.save({ transaction });

      return {
        newBalance: creditHolder.shareCredit - creditHolder.usedCredit
      };
    });

    return res.status(200).json({
      success: true,
      message: "Credits deducted successfully.",
      newBalance: result.newBalance
    });
  } catch (err) {

    if (err.status) {
      return res.status(err.status).json({
        success: false,
        message: err.message
      });
    }

    logger.error("deductUserCredits error:", err);
    return res.status(500).json({  success: false, message: "Internal server error." });
  }
};

// New: Check if a user is currently logged in on a specific machine
export const checkUserLoginStatus = async (req, res) => {
  try {
    const { userEmail, userMachineAddress } = req.body || {};

    if (!userEmail || !userMachineAddress) {
      return res.status(400).json({ success: false, message: "userEmail and userMachineAddress are required." });
    }

    const user = await User.findOne({ where: { userEmail } });
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const lastActivity = user.lastActivity ? new Date(user.lastActivity) : null;
    const lastLogout = user.lastLogout ? new Date(user.lastLogout) : null;

    // If no lastActivity, we treat as logged out
    if (!lastActivity || isNaN(lastActivity.getTime())) {
      return res.status(200).json({ success: true, status: 0 });
    }

    // If lastLogout exists and is same or after lastActivity => logged out
    if (lastLogout && !isNaN(lastLogout.getTime()) && lastLogout >= lastActivity) {
      return res.status(200).json({ success: true, status: 0 });
    }

    // Active session exists (lastActivity is after lastLogout or lastLogout is null)
    if (user.userMachineAddress && user.userMachineAddress === userMachineAddress) {
      // Logged in on the same machine
      return res.status(200).json({ success: true, status: 1 });
    }

    // Active session but on different machine address
    return res.status(200).json({ success: true, status: -1 });
  } catch (err) {
    logger.error("checkUserLoginStatus error:", err);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};