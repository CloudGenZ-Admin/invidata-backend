import { DataTypes } from "sequelize";

export default (sequelize) => {
  const SystemConfig = sequelize.define("SystemConfig", {
    
    clientJoiningFee: { type: DataTypes.INTEGER, defaultValue: 0 },
    clientAnnualFee: { type: DataTypes.INTEGER, defaultValue: 0 },

    partnerPlans: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: {
        Silver: {
          directCommission: 0,
          repeatCommission: 0,
          subCommission: 0,
          joiningFee: 0,
          annualFee: 0,
        },
        Gold: {
          directCommission: 0,
          repeatCommission: 0,
          subCommission: 0,
          joiningFee: 0,
          annualFee: 0,
        },
        Platinum: {
          directCommission: 0,
          repeatCommission: 0,
          subCommission: 0,
          joiningFee: 0,
          annualFee: 0,
        },
      },
    },
    

    
    maxDiscountPercentage: { type: DataTypes.INTEGER, defaultValue: 0 },
    maxDiscountAmount: { type: DataTypes.INTEGER, defaultValue: 0 },
  });

  return SystemConfig;
};
