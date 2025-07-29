export default (sequelize, DataTypes) => {
  const Subscription = sequelize.define('Subscription', {
    usersubscriptionID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    userID: { type: DataTypes.INTEGER, allowNull: false },
    planID: { type: DataTypes.INTEGER, allowNull: false },
    productID: { type: DataTypes.INTEGER, allowNull: false },
    usersubscriptionPurDate: { type: DataTypes.DATE, allowNull: false },
    usersubscriptionExpDate: { type: DataTypes.DATE, allowNull: false },
   usersubscriptionCancel: { type: DataTypes.BOOLEAN, defaultValue: false },
    usersubscriptionCancelDate: { type: DataTypes.DATE, allowNull: true }
  }, {
    tableName: 'Subscriptions'
  });

  Subscription.associate = (models) => {
    Subscription.belongsTo(models.User, { foreignKey: 'userID' });
    Subscription.belongsTo(models.Plan, { foreignKey: 'planID' });
  };

  return Subscription;
}; 
