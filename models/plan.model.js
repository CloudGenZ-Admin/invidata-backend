export default (sequelize, DataTypes) => {
  const Plan = sequelize.define('Plan', {
    planID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    planName: { type: DataTypes.STRING, allowNull: false },
    durationMonths: { type: DataTypes.INTEGER, allowNull: false },
    price: { type: DataTypes.FLOAT, allowNull: false },

    shareCredit: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    isEditable: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    },
    teamSize: {
      type: DataTypes.INTEGER,
      defaultValue: 0
    }



  }, {
    tableName: 'Plans'
  });

  Plan.associate = (models) => {
    Plan.hasMany(models.Subscription, { foreignKey: 'planID', onDelete: 'CASCADE' });
  };

  return Plan;
};
