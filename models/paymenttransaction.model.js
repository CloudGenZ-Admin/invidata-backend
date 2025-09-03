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
      type: DataTypes.UUID,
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


// GST --> Goods and Services Tax Bhi Bhejna Honga Amount Model Mein
// purche sub
//  add user + add credit

//  payment kis liye ho raha hai
//  Commition Add karte hai waha par payment ka webhook hai na
// //  Expiry Date bhi add karna hoga partner wale module mein

// Feature Code Chuta hai