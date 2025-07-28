const User = db.User;
export const getUserProfile = async (req, res) => {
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

    res.status(200).json({ success: true, data: user });
  } catch (err) {
    console.error('Error fetching user profile:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

