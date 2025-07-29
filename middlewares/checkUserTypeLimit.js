import db from '../models/index.js';
import logger from '../utils/logger.js';

export const checkUserTypeLimit = async (req, res, next) => {
  try {
    const user = req.user;
    const dbUser = await db.User.findByPk(user.userID);

    if (!dbUser) return res.status(404).json({ message: 'User not found' });

    // For Multi User: Check if max 10 team members exist
    if (dbUser.userType === 'Multiple User') {
      const count = await db.TeamUser.count({ where: { userID: user.userID } });
      if (count >= 10) {
        logger.warn(`UserID ${user.userID} tried to exceed team member limit`);
        return res.status(400).json({ message: 'Team limit exceeded. Max 10 users allowed.' });
      }
    }

    // For Single User: Block multi-user operations
    if (dbUser.userType === 'Single User') {
      req.isSingleUser = true;
    }

    next();
  } catch (error) {
    logger.error('Middleware error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
