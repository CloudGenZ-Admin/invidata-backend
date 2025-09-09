export default (sequelize, DataTypes) => {
  const PaymentTransaction = sequelize.define("PaymentTransaction", {
    transactionID: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    userID: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    partnerID: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    subscriptionID: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    paymentType: {
    type: DataTypes.ENUM("SUBSCRIPTION", "CREDITS", "OTHER"),
    allowNull: false,
  },
    amount: {
    type: DataTypes.FLOAT, //  Discounted price without GST
    allowNull: false,
  },
    gstAmount: {
    type: DataTypes.FLOAT,
    allowNull: false,
    defaultValue: 0,
  },
  //  iska sum revene honga 
    totalAmount: {
    type: DataTypes.FLOAT, //  amount + gstAmount
    allowNull: false,
  },
    gstType: {
    type: DataTypes.STRING,
    allowNull: true,
  },
    status: {
    type: DataTypes.ENUM("PENDING", "SUCCESS", "FAILED"),
    allowNull: false,
  },
    paymentDate: {
    type: DataTypes.DATE,
    allowNull: false,
  },
    notes: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  });

return PaymentTransaction;
};


