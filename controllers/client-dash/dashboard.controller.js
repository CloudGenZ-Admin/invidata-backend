import db from '../../models/index.js';
import bcrypt from 'bcrypt';
import { Op } from 'sequelize';
import logger from '../../utils/logger.js';
import { sendSubUserConfirmationEmail } from '../../utils/sendEmail.js';
import { verifySubUserToken } from '../../utils/tokenUtils.js';
const User = db.User;
const DiscountCoupon = db.DiscountCoupon;


export const getProfile = async (req, res) => {
  try {
    const currentUser = req.user;
    
    // If user is a Sub User, we need to get parent user's complete info
    if (currentUser.userType === 'Sub User' && currentUser.parentUserID) {
      const parentUser = await User.findByPk(currentUser.parentUserID, {
        attributes: [
       'subscriptionExpiryDate','shareCredit'
        ]
      });
      
      if (!parentUser) {
        return res.status(404).json({ message: 'Parent user not found.' });
      }
      
      // Combine Sub User's personal info with parent's subscription info
      const profileData = {
        ...currentUser.get({ plain: true }),
        subscriptionExpiryDate: parentUser.subscriptionExpiryDate,
        shareCredit: parentUser.shareCredit,
      };
      
      return res.status(200).json(profileData);
    }
    
    // For Single User and Multiple User, return as is
    res.status(200).json(currentUser);
  } catch (err) {
    logger.error('Get profile error:', err);
    res.status(500).json({ message: 'Error fetching profile.' });
  }
};


export const updateProfile = async (req, res) => {
  try {
    const { userFullname, userEmail, userMobile, addressStreet, addressCity, addressState, addressPincode, addressCountry } = req.body;
    const currentUser = req.user; 

 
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

    if (userMobile && userMobile.trim()) {
      const existingUser = await User.findOne({
        where: {
          userMobile: userMobile,
          userID: { [Op.ne]: currentUser.userID }
        }
      });
      if (existingUser) {
        return res.status(409).json({ message: `Mobile number '${userMobile}' is already in use by another account.` });
      }
      
   
      const isNewMobile = currentUser.userMobile !== userMobile.trim();
      currentUser.userMobile = userMobile;
      if (isNewMobile) {
        currentUser.userMobileOTPVerified = 'No';
      }
    } else if (userMobile === '' || userMobile === null) {
     
      currentUser.userMobile = null;
      currentUser.userMobileOTPVerified = 'Yes'; 
    }

    
    currentUser.userFullname = userFullname ?? currentUser.userFullname;
    
    currentUser.addressStreet = addressStreet ?? currentUser.addressStreet;
    currentUser.addressCity = addressCity ?? currentUser.addressCity;
    
    // Handle country field
    currentUser.addressCountry = addressCountry ?? currentUser.addressCountry;
    
    // Only update state and pincode for India users
    if (addressCountry === 'India') {
      currentUser.addressState = addressState ?? currentUser.addressState;
      currentUser.addressPincode = addressPincode ?? currentUser.addressPincode;
    } else if (addressCountry === 'Other') {
      // Clear state and pincode for non-India users
      currentUser.addressState = null;
      currentUser.addressPincode = null;
    }

    
    await currentUser.save();

  
    const { userPassword, ...updatedUser } = currentUser.get({ plain: true });

    res.status(200).json({ message: 'Profile updated successfully.', user: updatedUser });

  } catch (err) {
  
    logger.error('Update profile error:', err);
    res.status(500).json({ message: 'An error occurred while updating the profile.' });
  }
} 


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


// Sub-user only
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
        user.passwordChangedAt=new Date();
      
        userWithPassword.userPassword = hashedPassword;
        await userWithPassword.save();

        res.status(200).json({ message: 'Password changed successfully.' });
    } catch (err) {
        logger.error(`Password change error for user ${req.user.userID}:`, err);
        res.status(500).json({ message: 'Error changing password.' });
    }
};

// Sub-User Password Change by Team Owner
export const changeSubUserPassword = async (req, res) => {
  try {
    const owner = req.user;
    const { id } = req.params; // Sub-user ID
    const { oldPassword, newPassword } = req.body;

    // Find sub-user under this owner
    const subUser = await User.findOne({
      where: {
        userID: id,
        parentUserID: owner.userID,
        userType: 'Sub User'
      }
    });

    if (!subUser) {
      return res.status(404).json({ message: 'Sub-user not found or unauthorized.' });
    }

    
    const isMatch = await bcrypt.compare(oldPassword, subUser.userPassword);
    if (!isMatch) {
      return res.status(401).json({ message: 'Incorrect old password.' });
    }

 
    const hashedPassword = await bcrypt.hash(newPassword, 12);
    subUser.userPassword = hashedPassword;
    subUser.passwordChangedAt = new Date();
    await subUser.save();

    return res.status(200).json({ message: 'Sub-user password updated successfully.' });
  } catch (err) {
    logger.error(`Error changing sub-user password by owner ${req.user.userID}:`, err);
    return res.status(500).json({ message: 'Failed to change sub-user password.' });
  }
};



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



export const addSubUser = async (req, res) => {
  try {
    const owner = req.user;
    const { userFullname, userName, userEmail, userMobile, userPassword } = req.body;

    
    const currentSubUsers = await User.count({ where: { parentUserID: owner.userID } });
    if (currentSubUsers >= owner.maxSubUser) {
      return res.status(403).json({ message: `Cannot add more sub-users. Limit of ${owner.maxSubUser} reached.` });
    }

   
    const finalUserMobile = userMobile && userMobile.trim() ? userMobile.trim() : null;
    
   
    const duplicateConditions = [{ userName }, { userEmail }];
    if (finalUserMobile) {
      duplicateConditions.push({ userMobile: finalUserMobile });
    }

    const existingUser = await User.findOne({
      where: { [Op.or]: duplicateConditions }
    });
    if (existingUser) {
      let message = 'Username or email already in use.';
      if (finalUserMobile && existingUser.userMobile === finalUserMobile) {
        message = 'Username, email, or mobile already in use.';
      }
      return res.status(409).json({ message });
    }
    
   
    if (owner.userEmail === userEmail || owner.userName === userName) {
        return res.status(400).json({ message: "You cannot create a sub-user with your own credentials." });
    }

    const hashedPassword = await bcrypt.hash(userPassword, 12);

    const newSubUser = await User.create({
      userFullname,
      userName,
      userEmail,
      userMobile: finalUserMobile,
      userPassword: hashedPassword,
     


      parentUserID: owner.userID,
      userType: 'Sub User',
      

      isVerified: true, 
      userEmailOTPVerified: 'Yes',
      userMobileOTPVerified: finalUserMobile ? 'Yes' : 'Yes', 
    

      planName: owner.planName,
      planPrice: owner.planPrice,
      
      // Inherit subscription details from main user
      subscriptionExpiryDate: owner.subscriptionExpiryDate,
      subscriptionStatus: owner.subscriptionStatus,
    });
    
   
    const { userPassword: _, ...subUserWithoutPassword } = newSubUser.get({ plain: true });

    res.status(201).json({ message: 'Sub-user created successfully.', user: subUserWithoutPassword });
  } catch (err) {
    logger.error('Add sub-user error:', err);
    res.status(500).json({ message: 'Error creating sub-user.' });
  }
};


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

// Soft Delete
export const deleteSubUser = async (req, res) => {
  try {
    const { id } = req.params;

    const result = await User.destroy({
      where: {
        userID: id,
        parentUserID: req.user.userID,
        userType: "Sub User",
      },
     
    });

    if (result === 0) {
      return res.status(404).json({
        message: "Sub-user not found or you do not have permission to delete them.",
      });
    }

    res.status(200).json({ message: "Sub-user soft deleted successfully." });
  } catch (err) {
    logger.error("Delete sub-user error:", err);
    res.status(500).json({ message: "Error soft deleting sub-user." });
  }
};


export const upgradeUser = async (req, res) => {
  try {
    const user = req.user;

   
    if (user.userType !== 'Single User') {
      return res.status(400).json({ message: 'User is already on a multi-user plan.' });
    }

    // Upgrade logic
    user.userType = 'Multiple User';
    user.planName = 'Multiple UserPlan';
    user.planPrice = 999; 
    user.maxSubUser = 9;

    await user.save();

    res.status(200).json({
      message: 'User upgraded to Multi-User plan successfully.',
      upgradedUser: {
        userID: user.userID,
        userType: user.userType,
        planName: user.planName,
        maxSubUser: user.maxSubUser,
        planPrice: user.planPrice
      }
    });
  } catch (err) {
    logger.error('Upgrade user error:', err);
    res.status(500).json({ message: 'Error upgrading user to multi-user plan.' });
  }
};


// Block user from Master user to sub user
export const toggleBlockSubUser = async (req, res) => {
  try {
    const owner = req.user;
    const { id } = req.params;
    const { action } = req.body;

    if (!["block", "unblock"].includes(action)) {
      return res.status(400).json({ message: "Invalid action. Use 'block' or 'unblock'." });
    }

   
    const subUser = await User.findOne({
      where: {
        userID: id,
        parentUserID: owner.userID,
        userType: "Sub User",
      },
    });
    if (!subUser) {
      return res.status(404).json({ message: "Sub-user not found or unauthorized." });
    }
    const activeSubUsers = await User.count({
      where: {
        parentUserID: owner.userID,
        isBlocked: 0,
      },
    });
    
    if (action == "unblock" && owner.maxSubUser <= activeSubUsers + 1) {
      return res.status(405).json({
        message: "No user balance left",
      });
    }
  
    subUser.isBlocked = action === "block";
    await subUser.save();

    res.status(200).json({
      message: `Sub-user ${action === "block" ? "blocked" : "unblocked"} successfully.`,
      user: {
        userID: subUser.userID,
        userFullname: subUser.userFullname,
        userEmail: subUser.userEmail,
        userMobile: subUser.userMobile,
        isBlocked: subUser.isBlocked,
      },
    });
  } catch (err) {
    logger.error(`Block/unblock sub-user error by owner ${req.user.userID}:`, err);
    res.status(500).json({ message: "Failed to update sub-user block status." });
  }
};

// Exists User Making Sub-User

export const addExistingSubUser = async (req, res) => {
  try {
    const owner = req.user;
    const { userEmail } = req.body;

    if (!userEmail) return res.status(400).json({ message: "userEmail is required." });

    const subUser = await User.findOne({ where: { userEmail } });
    if (!subUser) return res.status(404).json({ message: "User with this email not found." });



    if (subUser.userID === owner.userID)
      return res.status(400).json({ message: "Cannot assign yourself." });
    if (subUser.userType === "Sub User")
      return res.status(400).json({ message: "User is already a Sub User." });
    if (subUser.userType !== "Single User")
      return res.status(400).json({ message: "Only Single Users can be converted." });

   
    await sendSubUserConfirmationEmail(subUser, owner);

    return res.status(200).json({ message: "Confirmation email sent to existing user." });

  } catch (err) {
    logger.error("Add existing sub-user error:", err);
    return res.status(500).json({ message: "Error sending confirmation email." });
  }
};

export const confirmSubUser = async (req, res) => {
  try {
    const { token, action } = req.body;

    if (!token || !action) {
      return res.status(400).json({ message: 'token and action are required.' });
    }
    if (!['accept', 'cancel'].includes(action)) {
      return res.status(400).json({ message: 'Invalid action.' });
    }

   
    const decoded = verifySubUserToken(token);
    if (!decoded) {
      return res.status(400).json({ message: 'Invalid or expired token.' });
    }

    const { userID, ownerID } = decoded;

    const subUser = await User.findByPk(userID);
    const owner = await User.findByPk(ownerID);

    if (!subUser || !owner) {
      return res.status(404).json({ message: 'User or Owner not found.' });
    }

    if (subUser.userID === owner.userID) {
      return res.status(400).json({ message: 'Cannot assign yourself as sub-user.' });
    }

    if (subUser.userType === 'Sub User') {
      return res.status(400).json({ message: 'User is already a Sub User.' });
    }

    if (subUser.userType !== 'Single User') {
      return res.status(400).json({ message: 'Only Single Users can be converted to Sub Users.' });
    }

    const currentSubUsers = await User.count({
      where: { parentUserID: owner.userID },
    });

    if (action === 'accept' && currentSubUsers >= owner.maxSubUser - 1) {  
      return res.status(400).json({ message: 'Owner has reached maximum sub-user limit.' });
    }

    if (!owner.cashfreeSubscriptionID || new Date(owner.subscriptionExpiryDate) < new Date()) {
      return res.status(400).json({ message: 'Owner must have an active subscription to add sub-users.' });
    }

    if (action === 'accept') {
      subUser.userType = 'Sub User';
      subUser.parentUserID = owner.userID;
      subUser.maxSubUser = 0;
      
      // Inherit subscription details from main user
      subUser.subscriptionExpiryDate = owner.subscriptionExpiryDate;
      subUser.subscriptionStatus = owner.subscriptionStatus;

      await subUser.save();

      logger.info(`User ${userID} successfully converted to Sub User under owner ${ownerID}`);

      return res.status(200).json({
        message: 'User successfully converted to Sub User.',
        user: {
          userID: subUser.userID,
          userFullname: subUser.userFullname,
          userEmail: subUser.userEmail,
          userType: subUser.userType,
          parentUserID: subUser.parentUserID,
        },
      });
    } else {
      logger.info(`User ${userID} declined Sub User invitation from owner ${ownerID}`);
      return res.status(200).json({ message: 'User declined Sub User invitation.' });
    }
  } catch (err) {
    logger.error('Confirm sub-user error:', err);
    return res.status(500).json({ message: 'Error confirming Sub User.' });
  }
};

// validate coupons 

export const validateCoupon = async (req, res) => {
  try {
    const { couponCode } = req.body;
    const userID = req.user.userID;
    if (!couponCode) {
      return res.status(400).json({ message: 'Coupon code is required.' });
    }

    const coupon = await DiscountCoupon.findOne({
      where: {
        couponCode: couponCode.toUpperCase().trim(),
        isActive: true,
        expiryDate: { [Op.gt]: new Date() },
        applicableTo: { [Op.in]: ['Client','Both'] },
      },
      attributes: ['couponCode', 'discountType', 'discountValue', 'creatorID', 'creatorType'],
    });

    if (!coupon) {
      return res.status(404).json({ message: 'Invalid or expired coupon.' });
    }

    const user = await User.findByPk(userID, {
      attributes: ['userID', 'partnerID'],
    });

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const isAllowed =
      (coupon.creatorType === 'Partner' && (user.partnerID == null || coupon.creatorID === user.partnerID)) ||
      coupon.creatorType === 'Admin' ||
      coupon.creatorType === 'SuperAdmin';

    if (!isAllowed) {
      return res.status(403).json({
        message: "You are not allowed to use this coupon.",
        couponCode: coupon.couponCode,
      });
    }

    return res.status(200).json({
      couponCode: coupon.couponCode,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      creatorID: coupon.creatorID,
      creatorType: coupon.creatorType,
      message: `Coupon '${coupon.couponCode}' is valid and authorized!`
    });

  } catch (err) {
    logger.error('Error validating coupon:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};