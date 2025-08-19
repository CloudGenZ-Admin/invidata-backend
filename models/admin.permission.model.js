import { DataTypes } from 'sequelize';

export default (sequelize) => {
  const AdminPermission = sequelize.define('AdminPermission', {
    permissionID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    adminID: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'admin',
        key: 'userID'
      }
    },
    entityType: {
      type: DataTypes.ENUM('Client', 'Partner'),
      allowNull: false
    },
    canCreate: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    canUpdate: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    canDelete: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    }
  }, {
    tableName: 'admin_permissions',
    timestamps: true,
    
    indexes: [
      {
        unique: true,
        fields: ['adminID', 'entityType']
      }
    ]
  });

  return AdminPermission;
};