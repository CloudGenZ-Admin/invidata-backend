export default (sequelize, DataTypes) => {
  const Payout = sequelize.define('Payout', {
    payoutID: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    submissionDate: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW
    },
    partnerID: { type: DataTypes.INTEGER, allowNull: false },
    month: { type: DataTypes.INTEGER, allowNull: false },
    year: { type: DataTypes.INTEGER, allowNull: false },
    totalAmount: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    status: {
      type: DataTypes.ENUM('Pending Review', 'Approved', 'Rejected', 'Paid'),
      defaultValue: 'Pending Review',
      allowNull: false
    },
    processedDate: { type: DataTypes.DATE, allowNull: true },
    rejectionReason: {
      type: DataTypes.TEXT,
      allowNull: true
    }
  }, { tableName: 'payouts', timestamps: true });

  Payout.associate = (models) => {
    Payout.belongsTo(models.Partner, { foreignKey: 'partnerID', as: 'Partner' });
   
    Payout.hasMany(models.Commission, { foreignKey: 'payoutID', as: 'Commissions' });
  };
  return Payout;
};
