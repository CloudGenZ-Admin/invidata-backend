import { DataTypes } from 'sequelize';

export default (sequelize) => {
  const PartnerBonus = sequelize.define('PartnerBonus', {
    bonusAwardID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    partnerID: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'partner_partners',
        key: 'partnerID'
      }
    },
    bonusThreshold: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: 'The sales threshold for which this bonus was awarded (e.g., 500000, 1000000).'
    },
    bonusAmount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
    },
    awardedDate: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW
    }
  }, {
    tableName: 'partner_awarded_bonuses',
    timestamps: false
  });
  return PartnerBonus;
};