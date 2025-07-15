export default (sequelize, DataTypes) => {
  const User = sequelize.define('User', {
    username: { type: DataTypes.STRING, allowNull: false, unique: true },
    fullname: { type: DataTypes.STRING, allowNull: false },
    email: { type: DataTypes.STRING, allowNull: false, unique: true },
    mobile: { type: DataTypes.STRING, allowNull: false, unique: true },
    password: { type: DataTypes.STRING, allowNull: false },
    address: { type: DataTypes.STRING },

    otp: { type: DataTypes.STRING },
    otpExpiresAt: { type: DataTypes.DATE },
    isVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
    is2FAEnabled: { type: DataTypes.BOOLEAN, defaultValue: false },

    resetToken: { type: DataTypes.STRING },
    resetTokenExpiresAt: { type: DataTypes.DATE },
  }, { tableName: 'Users' });

  User.associate = (models) => {
    User.hasMany(models.RefreshToken, { foreignKey: 'userId', onDelete: 'CASCADE' });
  };

  return User;
};
