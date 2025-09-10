import { DataTypes } from "sequelize";

export default (sequelize) => {
  const SystemConfig = sequelize.define("SystemConfig", {
    clientAnnualFee: { 
      type: DataTypes.INTEGER, 
      defaultValue: 12000 
    }, 
    clientMonthlyFee: { 
      type: DataTypes.INTEGER, 
      defaultValue: 900 
    }, 

    // Partner commission plans stored as JSON
    //   directCommission -> commission % for first payment
    //   repeatCommission -> commission % for subsequent payments
    //   subCommission -> commission % for parent/sub-distributor
    //   joiningFee -> one-time joining fee for the partner
    //   annualFee -> partner annual fee
    //   tenureYears -> number of years the commission applies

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
          tenureYears: 2, // commission valid for 2 payments/years
        },
        Gold: {
          directCommission: 0,
          repeatCommission: 0,
          subCommission: 0,
          joiningFee: 0,
          annualFee: 0,
          tenureYears: 3, // commission valid for 3 payments/years
        },
        Platinum: {
          directCommission: 0,
          repeatCommission: 0,
          subCommission: 0,
          joiningFee: 0,
          annualFee: 0,
          tenureYears: 5, // commission valid for 5 payments/years
        },
      },
    },

    maxDiscountPercentage: { 
      type: DataTypes.INTEGER, 
      defaultValue: 0 
    },
    maxDiscountAmount: { 
      type: DataTypes.INTEGER, 
      defaultValue: 0 
    },
  });

  return SystemConfig;
};
