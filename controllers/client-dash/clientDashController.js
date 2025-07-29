import db from '../../models/index.js';
import { Op } from 'sequelize';
import logger from '../../utils/logger.js';
const User = db.User;

// ✅ Create a team user (Multi User only)
export const createTeamUser = async (req, res) => {
  try {
    const { fullName, email } = req.body;
    const user = req.user;

    const dbUser = await db.User.findByPk(user.userID);
    if (!dbUser) return res.status(404).json({ message: 'User not found' });

    if (dbUser.userType !== 'Multiple User') {
      return res.status(403).json({ message: 'You are not allowed to create team users' });
    }

    const newTeamUser = await db.TeamUser.create({
      userID: user.userID,
      fullName,
      email,
    });

    return res.status(201).json({ success: true, teamUser: newTeamUser });
  } catch (err) {
    logger.error(' Error creating team user:', err);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ✅ Get all team users
export const getTeamUsers = async (req, res) => {
  try {
    const user = req.user;

    const teamUsers = await db.TeamUser.findAll({
      where: { userID: user.userID },
      attributes: { exclude: ['createdAt', 'updatedAt'] },
    });

    return res.json({ success: true, teamUsers });
  } catch (err) {
    logger.error(' Error fetching team users:', err);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// Get logged-in user profile (Single or Multi)

export const getMyProfile = async (req, res) => {
  try {
    const userID = req.user.userID;

    const user = await User.findByPk(userID, {
      attributes: {
        exclude: [
          'userID',
          'userPassword',
          'otp',
          'otpExpiresAt',
          'userEmailOtp',
          'userEmailOtpExpiresAt',
          'userMobileOtp',
          'userMobileOtpExpiresAt',
          'resetToken',
          'resetTokenExpiresAt',
          'lastOtpRequestIp',
          'lastOtpRequestUA',
          'is2FACompleted',
          'createdAt',
          'updatedAt',
          'isVerified',
          'referral',
          'userMobile',
          'userSubscribedTally',
          'userSubscribedManager'
        ]
      }
    });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    return res.status(200).json({ success: true, data: user });
  } catch (err) {
    logger.error('Error fetching user profile:', err);
    return res.status(500).json({ message: 'Internal server error' });
  }
};


//  Delete a team user
export const deleteTeamUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;

    const teamUser = await db.TeamUser.findOne({
      where: { id, userID: user.userID },
    });

    if (!teamUser) return res.status(404).json({ message: 'Team user not found' });

    await teamUser.destroy();

    return res.json({ success: true, message: 'Team user deleted successfully' });
  } catch (err) {
    logger.error('❌ Error deleting team user:', err);
    return res.status(500).json({ message: 'Internal server error' });
  }
};


// Find The user