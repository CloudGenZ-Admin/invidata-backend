import db from '../../models/index.js';
import bcrypt from 'bcrypt';
import { Op } from 'sequelize';
import logger from '../../utils/logger.js';

const User = db.User;

//  Accessible by All
export const getProfile = async (req, res) => {
  // The user object is already attached by the verifyToken middleware
  res.status(200).json(req.user);
};

//  - Accessible by All
export const updateProfile = async (req, res) => {
  try {
    const { userFullname, userEmail, userMobile, addressStreet  , addressCity ,addressState,addressPincode} = req.body;
    const currentUser = req.user; // The user performing the action


 
    if (userEmail) {
      const existingUser = await User.findOne({ 
        where: { 
          userEmail: userEmail,
          userID: { [Op.ne]: currentUser.userID } 
        } 
      });
      if (existingUser) {
        return res.status(409).json({ message: `Email '${userEmail}' is already in use by another account.` });
      }
      currentUser.userEmail = userEmail;
    }

    if (userMobile) {
      const existingUser = await User.findOne({
        where: {
          userMobile: userMobile,
          userID: { [Op.ne]: currentUser.userID }
        }
      });
      if (existingUser) {
        return res.status(409).json({ message: `Mobile number '${userMobile}' is already in use by another account.` });
      }
      currentUser.userMobile = userMobile;
    }

    // Update the user's fullname and address
    currentUser.userFullname = userFullname ?? currentUser.userFullname;
    
    currentUser.addressStreet = addressStreet ?? currentUser.addressStreet;
    currentUser.addressCity = addressCity ?? currentUser.addressCity;
    currentUser.addressState = addressState ?? currentUser.addressState;
    currentUser.addressPincode = addressPincode ?? currentUser.addressPincode;


    
    await currentUser.save();

  
    const { userPassword, ...updatedUser } = currentUser.get({ plain: true });

    res.status(200).json({ message: 'Profile updated successfully.', user: updatedUser });

  } catch (err) {
  
    logger.error('Update profile error:', err);
    res.status(500).json({ message: 'An error occurred while updating the profile.' });
  }
} 

//  Accessible by All
export const getCredits = async (req, res) => {
  try {
    let user = req.user;

    if (user.userType === 'Sub User') {
      user = await User.findByPk(user.parentUserID);
      if (!user) {
        return res.status(404).json({ message: 'Parent account not found.' });
      }
    }

    const remaining = (user.shareCredit || 0) - (user.usedCredit || 0);

    res.status(200).json({ creditsLeft: remaining });
  } catch (err) {
    logger.error('Get credits error:', err);
    res.status(500).json({ message: 'Error fetching credits.' });
  }
};


//  Sub-user only
export const changePassword = async (req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;
        const user = req.user; 


        const userWithPassword = await User.findByPk(user.userID);
        if (!userWithPassword) {
          
            return res.status(404).json({ message: "User not found." });
        }

      
        const isMatch = await bcrypt.compare(oldPassword, userWithPassword.userPassword);
        if (!isMatch) {
            return res.status(401).json({ message: 'Incorrect old password.' });
        }

      
        const hashedPassword = await bcrypt.hash(newPassword, 12);
        
      
        userWithPassword.userPassword = hashedPassword;
        await userWithPassword.save();

        res.status(200).json({ message: 'Password changed successfully.' });
    } catch (err) {
        logger.error(`Password change error for user ${req.user.userID}:`, err);
        res.status(500).json({ message: 'Error changing password.' });
    }
};

// --- Team Owner Controllers ---

export const listSubUsers = async (req, res) => {
  try {
    const subUsers = await User.findAll({
      where: { parentUserID: req.user.userID },
      attributes: { exclude: ['userPassword'] }
    });

   res.status(200).json(subUsers);
  } catch (err) {
    logger.error('List sub-users error:', err);
    res.status(500).json({ message: 'Error fetching sub-users.' });
  }
};


// subusers - Team Owner only
export const addSubUser = async (req, res) => {
  try {
    const owner = req.user;
    const { userFullname, userName, userEmail, userMobile, userPassword } = req.body;

    // Edge Case: Check sub-user limit
    const currentSubUsers = await User.count({ where: { parentUserID: owner.userID } });
    if (currentSubUsers >= owner.maxSubUser) {
      return res.status(403).json({ message: `Cannot add more sub-users. Limit of ${owner.maxSubUser} reached.` });
    }

    // Edge Case: Check for uniqueness
    const existingUser = await User.findOne({
      where: { [Op.or]: [{ userName }, { userEmail }, { userMobile }] }
    });
    if (existingUser) {
      return res.status(409).json({ message: 'Username, email, or mobile already in use.' });
    }
    
    // Edge Case: A Multi-User cannot create a sub-user of themselves.
    if (owner.userEmail === userEmail || owner.userName === userName) {
        return res.status(400).json({ message: "You cannot create a sub-user with your own credentials." });
    }

    const hashedPassword = await bcrypt.hash(userPassword, 12);

    const newSubUser = await User.create({
      userFullname,
      userName,
      userEmail,
      userMobile,
      userPassword: hashedPassword,
     


      parentUserID: owner.userID,
      userType: 'Sub User',
      

      isVerified: true, 
      userEmailOTPVerified: 'Yes',
      userMobileOTPVerified: 'Yes',
    

      planName: owner.planName,
      planPrice: owner.planPrice,
    });
    
   
    const { userPassword: _, ...subUserWithoutPassword } = newSubUser.get({ plain: true });

    res.status(201).json({ message: 'Sub-user created successfully.', user: subUserWithoutPassword });
  } catch (err) {
    logger.error('Add sub-user error:', err);
    res.status(500).json({ message: 'Error creating sub-user.' });
  }
};

// subusers - Team Owner only
export const updateSubUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { userFullname, userEmail,userMobile ,userName  } = req.body;

    
    const subUser = await User.findOne({ where: { userID: id, parentUserID: req.user.userID } });
    if (!subUser) {
      return res.status(404).json({ message: 'Sub-user not found or you do not have permission to edit them.' });
    }

    subUser.userFullname = userFullname ?? subUser.userFullname;
    subUser.userEmail = userEmail ?? subUser.userEmail;
    subUser.userMobile = userMobile ?? subUser.userMobile;
    subUser.userName = userName ?? subUser.userName;


    await subUser.save();
    
    res.status(200).json({ message: 'Sub-user updated successfully.', user: subUser });
  } catch (err) {
    logger.error('Update sub-user error:', err);
    res.status(500).json({ message: 'Error updating sub-user.' });
  }
};


export const deleteSubUser = async (req, res) => {
    try {
        const { id } = req.params;

        
        const result = await User.destroy({
            where: {
                userID: id,
                parentUserID: req.user.userID,
                userType: 'Sub User'
            }
        });

        if (result === 0) {
            return res.status(404).json({ message: 'Sub-user not found or you do not have permission to delete them.' });
        }

        res.status(200).json({ message: 'Sub-user deleted successfully.' });
    } catch (err) {
        logger.error('Delete sub-user error:', err);
        res.status(500).json({ message: 'Error deleting sub-user.' });
    }
};

//  Upgrade subscription  Single User to Multiple User

export const upgradeUser = async (req, res) => {
  try {
    const owner = req.user;
    const { userFullname, userName, userEmail, userMobile, userPassword } = req.body;

    
    if (owner.userType === 'Single User') {
      // User is trying to add their first sub-user, upgrade them automatically.
      logger.info(`Upgrading user ${owner.userID} from Single to Multiple User.`);
      
      // Upgrade the owner's account
      owner.userType = 'Multiple User';
      owner.planName = 'Multiple UserPlan'; 
    
      owner.maxSubUser = 10; 
      
   
      await owner.save();
    }
   
    const currentOwnerState = await User.findByPk(owner.userID);
    const currentSubUsers = await User.count({ where: { parentUserID: owner.userID } });
    
    if (currentSubUsers >= currentOwnerState.maxSubUser) {
      return res.status(403).json({ message: `Cannot add more sub-users. Limit of ${currentOwnerState.maxSubUser} reached. Please purchase more user slots.` });
    }

    
    const existingUser = await User.findOne({
      where: { [Op.or]: [{ userName }, { userEmail }, { userMobile }] }
    });
    if (existingUser) {
      return res.status(409).json({ message: 'Username, email, or mobile already in use.' });
    }
    
   
    if (owner.userEmail === userEmail || owner.userName === userName) {
        return res.status(400).json({ message: "You cannot create a sub-user with your own credentials." });
    }

    const hashedPassword = await bcrypt.hash(userPassword, 12);

    const newSubUser = await User.create({
      userFullname,
      userName,
      userEmail,
      userMobile,
      userPassword: hashedPassword,
      parentUserID: owner.userID,
      userType: 'Sub User',
      isVerified: true, 
      userEmailOTPVerified: 'Yes',
      userMobileOTPVerified: 'Yes',
      planName: owner.planName,
      planPrice: owner.planPrice,
    });
    
    const { userPassword: _, ...subUserWithoutPassword } = newSubUser.get({ plain: true });

    res.status(201).json({ 
        message: 'Sub-user created successfully. Your plan has been upgraded to a multi-user plan.', 
        user: subUserWithoutPassword 
    });

  } catch (err) {
    logger.error('Add sub-user error:', err);
    res.status(500).json({ message: 'Error creating sub-user.' });
  }
};