import { DataTypes } from 'sequelize';

export default (sequelize) => {
  const Invoice = sequelize.define('Invoice', {
    invoiceID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    userID: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: 'ID of the end customer who made the purchase.'
    },
    partnerID: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'partner_partners',
        key: 'partnerID'
      },
      comment: 'ID of the partner who made the sale.'
    },
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      comment: 'The total amount of the invoice in Rupees (excluding GST).'
    },
    invoiceType: {
      type: DataTypes.ENUM('FirstInvoice', 'Renewal'),
      allowNull: false,
      comment: 'Used to determine commission percentage (first vs subsequent).'
    },
    invoiceDate: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW
    },
    commissionProcessed: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        comment: 'Set to true after the commission for this invoice is calculated and paid.'
    }
  }, {
    tableName: 'partner_invoices',
    timestamps: true
  });
  return Invoice;
};