import Joi from 'joi';

export const adminCreateCouponSchema = Joi.object({
  couponCode: Joi.string()
    .trim()
    .uppercase()
    .min(3)
    .max(20)
    .required(),
  
  discountType: Joi.string()
    .valid('Percentage', 'Flat')
    .required(),

  discountValue: Joi.when('discountType', {
    is: 'Percentage',
    then: Joi.number()
      .greater(0)
      .max(100)
      .required()
      .messages({
        'number.greater': 'Discount percentage must be greater than 0.',
        'number.max': 'Percentage discount cannot exceed 100%.',
      }),
    otherwise: Joi.number()
      .greater(0) 
      .required()
      .messages({
        'number.greater': 'Flat discount value must be greater than 0.',
      }),
  }),

  expiryDate: Joi.date()
    .iso()
    .greater('now')
    .required()
    .messages({
      'date.greater': 'Expiry date must be in the future.',
    }),

  applicableTo: Joi.string()
    .valid('Client', 'Partner', 'Both')
    .default('Both'),
});

export const partnerCreateCouponSchema = Joi.object({
  couponCode: Joi.string()
    .trim()
    .uppercase()
    .min(3)
    .max(20)
    .required(),

  discountType: Joi.string()
    .valid('Percentage', 'Flat')
    .required(),

  discountValue: Joi.when('discountType', {
    is: 'Percentage',
    then: Joi.number()
      .greater(0)
      .max(100)
      .required()
      .messages({
        'number.greater': 'Discount percentage must be greater than 0.',
        'number.max': 'Percentage discount cannot exceed 100%.',
      }),
    otherwise: Joi.number()
      .greater(0)
      .required()
      .messages({
        'number.greater': 'Flat discount value must be greater than 0.',
      }),
  }),

  expiryDate: Joi.date()
    .iso()
    .greater('now')
    .required()
    .messages({
      'date.greater': 'Expiry date must be in the future.',
    }),
});

export const couponIdParamSchema = Joi.object({
  id: Joi.number()
    .integer()
    .greater(0) 
    .required()
    .messages({
      'number.greater': 'Coupon ID must be a positive integer.',
    }),
});
