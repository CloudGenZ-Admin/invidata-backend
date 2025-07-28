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
      type: DataTypes.STRING(20),
      allowNull: false,
      unique: true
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
    // --- Fields for Phase 2 (Profile Completion) ---
    companyName: {
      type: DataTypes.STRING(200)
    },
    businessType: {
      type: DataTypes.ENUM('Proprietorship', 'Partnership', 'Pvt_Ltd', 'LLP', 'Other')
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
    tierID: {
      type: DataTypes.INTEGER,
      // allowNull: false, // This should be set after they choose a plan
    },
    status: {
      type: DataTypes.ENUM('Pending', 'Approved', 'Rejected', 'Hold'),
      allowNull: false,
      defaultValue: 'Pending'
    },
    // --- Verification & Profile Status Fields ---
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
    isProfileComplete: { // To track if they have filled the second form
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    is2FACompleted: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false
    },

    lastRequestIP: {
      type: DataTypes.STRING(45),
      allowNull: true
    },
    lastRequestUA: {
      type: DataTypes.STRING(255),
      allowNull: true
    },

     //  OTP Fields (hashed)
    partnerEmailOtp: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    partnerMobileOtp: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    //  OTP Expiry
    partnerEmailOtpExpiresAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    partnerMobileOtpExpiresAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },

    // OTP Verification Flags 
    partnerEmailOTPVerified: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    partnerMobileOTPVerified: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },




  }, {
    tableName: 'partner_partners',
    timestamps: true, // `createdAt` and `updatedAt`
  });

  return Partner;
}; 