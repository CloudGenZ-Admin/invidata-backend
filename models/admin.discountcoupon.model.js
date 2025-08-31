import { DataTypes } from 'sequelize';

export default (sequelize) => {
  const DiscountCoupon = sequelize.define('DiscountCoupon', {
    couponID: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    couponCode: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      comment: 'The unique, case-insensitive code for the coupon (eg:- SUMMER25).'
    },
    discountType: {
      type: DataTypes.ENUM('Percentage', 'Flat'),
      allowNull: false,
      comment: 'The type of discount offered.'
    },
    discountValue: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      comment: 'The value of the discount.'
    },
    expiryDate: {
      type: DataTypes.DATE,
      allowNull: false,
      comment: 'The date and time when the coupon expires.'
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      allowNull: false,
      comment: 'Indicates if the coupon can be used.'
    },
    creatorID: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: 'The ID of the user (Admin, SuperAdmin, or Partner) who created this coupon.'
    },
    creatorType: {
      type: DataTypes.ENUM('SuperAdmin', 'Admin', 'Partner'),
      allowNull: false,
      comment: 'The role of the user who created this coupon.'
    },
    applicableTo: {
      type: DataTypes.ENUM('Client', 'Partner', 'Both'),
      allowNull: false,
      defaultValue: 'Client',
      comment: 'Specifies which user type can apply this coupon.'
    }
  }, {
    tableName: 'discount_coupons',
    timestamps: true,
    hooks: {
      beforeValidate: (coupon) => {
        if (coupon.couponCode) {
          coupon.couponCode = coupon.couponCode.toUpperCase().trim();
        }
      }
    }
  });

  return DiscountCoupon;
};