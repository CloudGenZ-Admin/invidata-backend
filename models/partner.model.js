import { DataTypes } from 'sequelize';

export default (sequelize) => {
  const Partner = sequelize.define('Partner', {
    partnerID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      field: 'partnerID'
    },
    userName: {
      type: DataTypes.STRING(150),
      allowNull: false,
      unique: true
    },
    fullName: {
      type: DataTypes.STRING(150),
      allowNull: false,
    },
    mobileNumber: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: false,
      validate: {
        isUnique: async function (value) {
          if (value) {
            const existingPartner = await this.constructor.findOne({
              where: {
                mobileNumber: value,
                partnerID: { [sequelize.Sequelize.Op.ne]: this.partnerID || 0 }
              }
            });
            if (existingPartner) {
              throw new Error('Mobile number already exists');
            }
          }
        }
      }
    },
    email: {
      type: DataTypes.STRING(150),
      allowNull: false,
      unique: true,
      validate: {
        isEmail: true
      }
    },
    password: {
      type: DataTypes.STRING(255),
      allowNull: false
    },
    altEmail: {
      type: DataTypes.STRING(150),
      allowNull: true
    },
    whatsappNumber: {
      type: DataTypes.STRING(20),
      allowNull: true
    },


    // (Profile Completion) ---

    companyName: {
      type: DataTypes.STRING(200)
    },
    businessType: {
      type: DataTypes.ENUM('Proprietorship', 'Partnership', 'Pvt Ltd', 'LLP', 'Other')
    },
    gstNumber: {
      type: DataTypes.STRING(50)
    },
    panNumber: {
      type: DataTypes.STRING(20)
    },

    companyWebsite: {
      type: DataTypes.STRING(255)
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

    country: {
      type: DataTypes.STRING(100),
      allowNull: true,
      defaultValue: 'India',
    },

    tier: {
      type: DataTypes.ENUM('Silver', 'Gold', 'Platinum'),
      allowNull: true,
      defaultValue: null,
      comment: 'Tier of the partner (Silver, Gold, Platinum)'
    },

    cumulativeSales: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0
    },
    bonusMilestonesAchieved: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: []
    },

    parentPartnerID: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'partner_partners',
        key: 'partnerID'
      },
      comment: 'ID of the parent partner who created this partner as a sub-distributor.'
    },

    status: {
      type: DataTypes.ENUM('Pending', 'Approved', 'Rejected', 'Hold', 'Independent', 'Invited'),
      defaultValue: 'Pending',
      allowNull: false,
    },

    subscriptionExpiryDate: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Subscription expiry date from Cashfree'
    },

    subscriptionID: {
      type: DataTypes.STRING,
      comment: 'Subscription ID from Cashfree'
    },



    mobileOtp: {
      type: DataTypes.STRING,
    },
    emailOtp: {
      type: DataTypes.STRING,
    },
    otpExpiresAt: {
      type: DataTypes.DATE,
    },
    isMobileVerified: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    isEmailVerified: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },

    isProfileComplete: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },


    lastRequestIP: {
      type: DataTypes.STRING(45),
      allowNull: true
    },
    lastRequestUA: {
      type: DataTypes.STRING(255),
      allowNull: true
    },


    partnerEmailOtp: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    partnerMobileOtp: {
      type: DataTypes.STRING,
      allowNull: true,
    },


    partnerEmailOtpExpiresAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    partnerMobileOtpExpiresAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    referralCode: {
      type: DataTypes.STRING(10),
      allowNull: true,
      unique: true,

    },

    isBlocked: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false,
    },

    failedOTPAttempts: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      allowNull: false,
    },

    isOTPBlocked: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false,
      comment: 'True if account is blocked due to multiple failed OTP attempts',
    },


    passwordChangedAt: {
      type: DataTypes.DATE,
      allowNull: true,

    },
    lastActivity: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Last time partner was active (login/refresh)'
    },
    lastLogout: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: 'Last time partner logged out'
    },



  }, {
    tableName: 'partner_partners',
    timestamps: true,
    paranoid: true,
  });

  Partner.associate = (models) => {
    Partner.hasMany(models.User, { foreignKey: 'partnerID', as: 'ReferredUsers' });
    Partner.hasMany(models.PartnerDocument, { foreignKey: 'partnerID', as: 'Documents' });
    Partner.hasMany(models.PartnerRefreshToken, { foreignKey: 'partnerId', as: 'RefreshTokens' });
    Partner.belongsTo(Partner, { as: 'ParentPartner', foreignKey: 'parentPartnerID' });
    Partner.hasMany(Partner, { as: 'SubDistributors', foreignKey: 'parentPartnerID' });
  };


  return Partner;
};