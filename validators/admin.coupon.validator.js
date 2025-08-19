import Joi from 'joi';

export const adminCreateCouponSchema = Joi.object({
  couponCode: Joi.string().trim().uppercase().min(3).max(20).required(),
  discountType: Joi.string().valid('Percentage', 'Flat').required(),
  discountValue: Joi.when('discountType', {
    is: 'Percentage',
    then: Joi.number().positive().max(100).required(),
    otherwise: Joi.number().positive().required(),
  }),
  expiryDate: Joi.date().iso().greater('now').required().messages({
    'date.greater': 'Expiry date must be in the future',
  }),
  applicableTo: Joi.string().valid('Client', 'Partner', 'Both').default('Both'),
});


export const partnerCreateCouponSchema = Joi.object({
  couponCode: Joi.string().trim().uppercase().min(3).max(20).required(),
  discountType: Joi.string().valid('Percentage', 'Flat').required(),
  discountValue: Joi.when('discountType', {
    is: 'Percentage',
    then: Joi.number().positive().max(100).required(),
    otherwise: Joi.number().positive().required(),
  }),
  expiryDate: Joi.date().iso().greater('now').required().messages({
    'date.greater': 'Expiry date must be in the future',
  }),
});


export const couponIdParamSchema = Joi.object({
    id: Joi.number().integer().positive().required(),
});