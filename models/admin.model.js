import { DataTypes } from 'sequelize';

export default (sequelize) => {
  const Admin = sequelize.define('Admin', {
    userID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    userFullname: {
      type: DataTypes.STRING,
      allowNull: false
    },
    userName: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },
    userEmail: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: { isEmail: true }
    },
    userMobile: {
      type: DataTypes.STRING,
      allowNull: true,
      validate: { len: [10, 15] }
    },
    userPassword: {
      type: DataTypes.STRING,
      allowNull: false
    },
    userType: {
      type: DataTypes.ENUM('SuperAdmin', 'Admin'),
      allowNull: false,
      defaultValue: 'Admin'
    },

    
    
  }, {
    tableName: 'admin',
    timestamps: true
  });

   Admin.associate = (models) => {
    Admin.hasMany(models.AdminPermission, {
      foreignKey: 'adminID',
      as: 'Permissions'
    });
  };

  return Admin;
};
