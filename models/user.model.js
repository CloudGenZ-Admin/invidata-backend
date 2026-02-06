export default (sequelize, DataTypes) => {
  const User = sequelize.define('User', {
    userID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },


    userFullname: { type: DataTypes.STRING, allowNull: false },
    userName: { type: DataTypes.STRING, allowNull: false, unique: true },

    userEmail: { type: DataTypes.STRING, allowNull: false, unique: true },

    userMobile: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: {
        name: 'unique_mobile',
        msg: 'Mobile number already exists'
      },
      validate: {
        isUnique: function (value) {

          if (value && value.trim()) {
            return User.findOne({ where: { userMobile: value } })
              .then(user => {
                if (user && user.userID !== this.userID) {
                  throw new Error('Mobile number already exists');
                }
              });
          }
        }
      }
    },
    userPassword: { type: DataTypes.STRING, allowNull: false },



    parentUserID: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'Users',
        key: 'userID'
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE'
    },



    partnerID: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'partner_partners',
        key: 'partnerID'
      },
      onDelete: 'SET NULL'
    },


    referral: { type: DataTypes.STRING, allowNull: true },

    registrationStatus: {
      type: DataTypes.ENUM('Invited', 'Completed'),
      allowNull: false,
      defaultValue: 'Completed',
      comment: 'Tracks if the user was pre-registered via partner invitation or fully signed up.'
    },



    cashfreeSubscriptionID: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
      comment: 'Cashfree recurring subscription ID'
    },

    subscriptionExpiryDate: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Subscription expiry date from Cashfree'
    },

    subscriptionStatus: {
      type: DataTypes.ENUM('NotSubscribed', 'Active', 'Failed', 'Cancelled'),
      defaultValue: 'NotSubscribed',
      allowNull: false,
    },

    userType: {
      type: DataTypes.ENUM(
        'Free User',
        'Single User',
        'Multiple User',
        'Sub User'
      ),
      allowNull: false,
      defaultValue: 'Single User'
    },

    userSubscribedManager: { type: DataTypes.BOOLEAN, defaultValue: false },

    planName: {
      type: DataTypes.ENUM('Free Trial Plan', 'Single UserPlan', 'Multiple UserPlan'),
      allowNull: false,
      defaultValue: 'Single UserPlan',
      comment: 'Type of plan user has'
    },

    planPrice: {
      type: DataTypes.FLOAT,
      allowNull: false,
      defaultValue: 199.00,
      comment: 'Price of the user plan'
    },


    shareCredit: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },

    usedCredit: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Total used credits by the user'
    },

    maxSubUser: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,  // Changed from 0 to 1
      validate: {
        max: 9
      },
      comment: 'Maximum sub-users allowed (max 9)'
    },

    paymentFrequency: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Number of successful payments made by user (for commission calculation)'
    },

    addressStreet: {
      type: DataTypes.STRING(255)
    },
    addressCity: {
      type: DataTypes.STRING(100)
    },
    addressState: {
      type: DataTypes.STRING(100)
    },
    addressPincode: {
      type: DataTypes.STRING(15)
    },

    addressCountry: {
      type: DataTypes.STRING(100),
      defaultValue: 'India',
    },



    userEmailOTPVerified: { type: DataTypes.STRING, defaultValue: 'Yes' },
    userMobileOTPVerified: { type: DataTypes.STRING, defaultValue: 'No' },


    otp: { type: DataTypes.STRING },
    otpExpiresAt: { type: DataTypes.DATE },
    isVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
    is2FACompleted: { type: DataTypes.BOOLEAN, defaultValue: false },


    lastOtpRequestIp: { type: DataTypes.STRING },
    lastOtpRequestUA: { type: DataTypes.STRING },

    resetToken: { type: DataTypes.STRING },
    resetTokenExpiresAt: { type: DataTypes.DATE },


    userEmailOtp: { type: DataTypes.STRING },
    userMobileOtp: { type: DataTypes.STRING },
    userEmailOtpExpiresAt: { type: DataTypes.DATE },
    userMobileOtpExpiresAt: { type: DataTypes.DATE },



    userMachineAddress: {
      type: DataTypes.STRING,
      allowNull: true,
    },


    isBlocked: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false,
    },

    passwordChangedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Tracks when user last changed password'
    },

    lastActivity: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Last time user was active (refresh token hit)'
    },

    lastLogout: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Last time user logged out'
    },

    failedOTPAttempts: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: 'Number of failed OTP verification attempts'
    },
    lastFailedOTPAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Timestamp of the last failed OTP attempt'
    },

    fromSoftware: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: 'Indicates if user was created from software product controller (true) or auth controller (false)'
    },

  }, {
    paranoid: true,
    timestamps: true,
    tableName: 'Users'
  });

  User.associate = (models) => {


    User.hasMany(models.RefreshToken, {
      foreignKey: 'userId',
      onDelete: 'CASCADE'
    });


    User.hasMany(models.User, {
      as: 'TeamUsers',
      foreignKey: 'parentUserID',
      onDelete: 'CASCADE'
    });

    User.belongsTo(models.User, {
      as: 'ParentUser',
      foreignKey: 'parentUserID',
      onDelete: 'CASCADE'
    });


    User.belongsTo(models.Partner, {
      foreignKey: 'partnerID',
      onDelete: 'SET NULL'
    });

    models.Partner.hasMany(models.User, {
      foreignKey: 'partnerID',
      onDelete: 'SET NULL'
    });
  };

  User.associate = (models) => {
    User.belongsTo(models.Partner, { foreignKey: 'partnerID', onDelete: 'SET NULL', as: 'Partner' });
    User.hasMany(models.User, { as: 'TeamUsers', foreignKey: 'parentUserID', onDelete: 'CASCADE' });
    User.belongsTo(models.User, { as: 'ParentUser', foreignKey: 'parentUserID', onDelete: 'CASCADE' });
    User.hasMany(models.RefreshToken, { foreignKey: 'userId', onDelete: 'CASCADE' });
  };



  return User;
};