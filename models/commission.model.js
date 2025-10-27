export default (sequelize, DataTypes) => {
  const Commission = sequelize.define('Commission', {
    commissionID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    clientID: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'Users',
        key: 'userID'
      },
      onDelete: 'CASCADE'
    },
    partnerID: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'partner_partners',
        key: 'partnerID'
      },
      onDelete: 'CASCADE'
    },

     payoutID: { 
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'payouts',
        key: 'payoutID'
      },
      onDelete: 'SET NULL'
    },


    percentage: {
      type: DataTypes.DECIMAL(5, 2),
      allowNull: false
    },
    
    // ISKA SUM COmmition bangenga 
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false
    },

    commissionDate: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW
    },
    status: {
      type: DataTypes.ENUM('Pending', 'Pending Review', 'Approved', 'Rejected'),
      allowNull: false,
      defaultValue: 'Pending'
    },
    paymentDate: {
      type: DataTypes.DATE,
      allowNull: true
    },
    invoiceType: {
      type: DataTypes.ENUM('First', 'Subsequent', 'Bonus', 'Manual'),
      allowNull: false
    },
    originalAmount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false
    }
  }, {
    tableName: 'commissions',
    timestamps: true,
    indexes: [
      {
        fields: ['clientID']
      },
      {
        fields: ['partnerID']
      },
      {
        fields: ['status']
      },
      {
        fields: ['commissionDate']
      }
    ]
  });

  Commission.associate = (models) => {
    Commission.belongsTo(models.User, { foreignKey: 'clientID', as: 'Client' });
    Commission.belongsTo(models.Partner, { foreignKey: 'partnerID', as: 'Partner' });
    
  
    Commission.belongsTo(models.Payout, { foreignKey: 'payoutID', as: 'Payout' });

   
    models.User.hasMany(Commission, { foreignKey: 'clientID', as: 'GeneratedCommissions' });
    models.Partner.hasMany(Commission, { foreignKey: 'partnerID', as: 'Commissions' });
  };

  return Commission;
};