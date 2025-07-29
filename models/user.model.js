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
    userMobile: { type: DataTypes.STRING, allowNull: false, unique: true },
    userPassword: { type: DataTypes.STRING, allowNull: false },


    //  Sub-user structure — only used for "Multiple User" plans
    parentUserID: {
      type: DataTypes.INTEGER, //  must match userID
      allowNull: true,
      references: {
        model: 'Users',
        key: 'userID'
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE'
    },


    // ✅ Referral / Partner system
    partnerID: {
      type: DataTypes.INTEGER, //  match with Partner schema
      allowNull: true,
      references: {
        model: 'partner_partners', //  match the Partner model's tableName
        key: 'partnerID'
      },
      onDelete: 'SET NULL'
    },

    // Optional referral code
    referral: { type: DataTypes.STRING, allowNull: true },



    address: { type: DataTypes.STRING },

    // subscription flags
    userEmailOTPVerified: { type: DataTypes.STRING, defaultValue: 'Yes' }, // 'Yes' / 'No'
    userMobileOTPVerified: { type: DataTypes.STRING, defaultValue: 'No' },

    //  Handle By Cashfree Subcription
    // userType: {
    //   type: DataTypes.ENUM('Single User', 'Multiple User','Sub User'),
    //   allowNull: false,
    //   defaultValue: NULL
    // },

    userSubscribedTally: { type: DataTypes.STRING, defaultValue: 'No' }, // 'Yes' / 'No'
    userSubscribedManager: { type: DataTypes.STRING, defaultValue: 'No' }, // 'Yes' / 'No'

    //  Security & verification fields
    otp: { type: DataTypes.STRING },
    otpExpiresAt: { type: DataTypes.DATE },
    isVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
    is2FACompleted: { type: DataTypes.BOOLEAN, defaultValue: false },

    // IP/device trackings
    lastOtpRequestIp: { type: DataTypes.STRING },
    lastOtpRequestUA: { type: DataTypes.STRING },

    resetToken: { type: DataTypes.STRING },
    resetTokenExpiresAt: { type: DataTypes.DATE },

    // New OTP verification fields
    userEmailOtp: { type: DataTypes.STRING },
    userMobileOtp: { type: DataTypes.STRING },
    userEmailOtpExpiresAt: { type: DataTypes.DATE },
    userMobileOtpExpiresAt: { type: DataTypes.DATE },

  }, {
    tableName: 'Users'
  });

  User.associate = (models) => {
    // Subscriptions and tokens
    User.hasMany(models.Subscription, {
      foreignKey: 'userID',
      onDelete: 'CASCADE'
    });

    User.hasMany(models.RefreshToken, {
      foreignKey: 'userId',
      onDelete: 'CASCADE'
    });

    // Self-association (Team Users)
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

    // Partner association
    User.belongsTo(models.Partner, {
      foreignKey: 'partnerID',
      onDelete: 'SET NULL'
    });

    models.Partner.hasMany(models.User, {
      foreignKey: 'partnerID',
      onDelete: 'SET NULL'
    });
  };


  return User;
};
