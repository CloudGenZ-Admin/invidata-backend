import Joi from 'joi';

export const registerSchema = Joi.object({
  username: Joi.string().alphanum().min(3).max(30).required(),
  fullname: Joi.string().min(3).required(),
  email: Joi.string().email().required(),
  mobile: Joi.string().pattern(/^[0-9]{10}$/).required().messages({
    'string.pattern.base': 'Mobile number must be 10 digits.'
  }),
  password: Joi.string().min(8).required().messages({
    'string.min': 'Password must be at least 8 characters long.'
  }),
  address: Joi.string().allow('', null),
});

export const loginSchema = Joi.object({
  identifier: Joi.string().required(),
  password: Joi.string().required()
});

// Fixed: Renamed to otpVerifySchema for consistency.
export const otpVerifySchema = Joi.object({
  identifier: Joi.string().required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required().messages({
      'string.length': 'OTP must be 6 digits.',
      'string.pattern.base': 'OTP must only contain numbers.'
  })
});

export const requestResetSchema = Joi.object({
  identifier: Joi.string().required()
});

export const resetPasswordSchema = Joi.object({
  token: Joi.string().required(),
  newPassword: Joi.string().min(8).required().messages({
      'string.min': 'New password must be at least 8 characters long.'
  })
});


export const createSubscriptionSchema = Joi.object({
  planID: Joi.number().integer().required(),
  productID: Joi.number().integer().required()
});

export const cancelSubscriptionSchema = Joi.object({
  usersubscriptionID: Joi.number().integer().required()
});