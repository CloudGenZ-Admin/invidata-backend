import db from '../../models/index.js';
import logger from '../../utils/logger.js';

const User = db.User;

// POST /client-dash/subscribe
export const purchaseSubscription = async (req, res) => {
  try {
    const { userType, userCount, durationMonths } = req.body;
    const user = req.user;

    if (!userType || !userCount || !durationMonths) {
      return res.status(400).json({ message: 'Missing required fields.' });
    }

    // Debug logging
    logger.info('Purchase subscription request:', { 
      userId: user.userID, 
      currentUserType: user.userType,
      newUserType: userType, 
      userCount, 
      durationMonths 
    });

    // Calculate expiry date
    const now = new Date();
    const validUntil = new Date(now.getFullYear(), now.getMonth() + durationMonths, now.getDate());

    // Set user type and related details
    user.userType = userType;
    user.validUntil = validUntil.toISOString().slice(0, 10);
    user.maxSubUser = userType === 'Multiple User' ? userCount : 1;
    // Optionally, set initial credits
    if (!user.shareCredit) user.shareCredit = 100;

    await user.save();

    // Debug logging after save
    logger.info('Subscription purchased successfully:', { 
      userId: user.userID, 
      userType: user.userType,
      maxSubUser: user.maxSubUser,
      validUntil: user.validUntil 
    });

    const { userPassword, ...subscription } = user.get({ plain: true });
    res.status(200).json({ message: 'Subscription purchased successfully.', subscription });
  } catch (err) {
    logger.error('Purchase subscription error:', err);
    res.status(500).json({ message: 'Error purchasing subscription.' });
  }
};

// POST /client-dash/credits
export const addCredits = async (req, res) => {
  try {
    const { amount } = req.body;
    const user = req.user;
    if (!amount || typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ message: 'Invalid amount.' });
    }
    user.shareCredit = (user.shareCredit || 0) + amount;
    await user.save();
    const { userPassword, ...subscription } = user.get({ plain: true });
    res.status(200).json({ message: 'Credits added successfully.', subscription });
  } catch (err) {
    logger.error('Add credits error:', err);
    res.status(500).json({ message: 'Error adding credits.' });
  }
};

// POST /client-dash/users
export const addUsers = async (req, res) => {
  try {
    const { count } = req.body;
    
    // Refresh user data from database to ensure we have the latest state
    const user = await User.findByPk(req.user.userID, {
      attributes: { 
        exclude: [
          'userPassword', 'otp', 'otpExpiresAt', 'resetToken', 'resetTokenExpiresAt',
          'userEmailOtp', 'userMobileOtp', 'userEmailOtpExpiresAt', 'userMobileOtpExpiresAt'
        ] 
      },
    });
    
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }
    
    // Debug logging
    logger.info('Add users request:', { 
      userId: user.userID, 
      userType: user.userType, 
      maxSubUser: user.maxSubUser,
      count 
    });
    
    if (!count || typeof count !== 'number' || count <= 0) {
      return res.status(400).json({ message: 'Invalid user count.' });
    }
    
    if (user.userType !== 'Multiple User') {
      logger.warn('User type mismatch:', { 
        expected: 'Multiple User', 
        actual: user.userType,
        userId: user.userID 
      });
      return res.status(403).json({ message: 'Only multi-user plans can add users.' });
    }
    
    user.maxSubUser = (user.maxSubUser || 1) + count;
    await user.save();
    const { userPassword, ...subscription } = user.get({ plain: true });
    res.status(200).json({ message: 'Users added successfully.', subscription });
  } catch (err) {
    logger.error('Add users error:', err);
    res.status(500).json({ message: 'Error adding users.' });
  }
};