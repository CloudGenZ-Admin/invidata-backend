import Joi from 'joi';

export const registerSchema = Joi.object({
  userName: Joi.string().alphanum().min(3).max(30).required(),
  userFullname: Joi.string().min(3).required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).allow(null, '').messages({
    'string.pattern.base': 'Mobile number must be 10 digits.'
  }),
  userPassword: Joi.string().min(8).required().messages({
    'string.min': 'Password must be at least 8 characters long.'
  }),

  country: Joi.string().valid('India', 'Other').required(),
  addressStreet: Joi.string().max(255).required(),
  addressCity: Joi.string().max(100).required(),
  addressState: Joi.string().max(100).when('country', {
    is: 'India',
    then: Joi.required(),
    otherwise: Joi.optional().allow('', null)
  }),
  addressPincode: Joi.string().max(15).when('country', {
    is: 'India',
    then: Joi.required(),
    otherwise: Joi.optional().allow('', null)
  }),
  
  referral: Joi.string().allow('', null) 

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


export const loginOtpRequestSchema = Joi.object({
  identifier: Joi.string().required()
});

export const loginOtpVerifySchema = Joi.object({
  identifier: Joi.string().required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required()
});


export const resetOTPRequestSchema = Joi.object({
  identifier: Joi.string().required()
});

export const resetOTPVerifySchema = Joi.object({
  identifier: Joi.string().required(),
  emailOtp: Joi.string().length(6).pattern(/^[0-9]+$/).required(),
  mobileOtp: Joi.string().length(6).pattern(/^[0-9]+$/).allow(null, ''),
  newPassword: Joi.string().min(8).required()
});

export const registerWithReferralSchema = Joi.object({
  userFullname: Joi.string().min(3).required(),
  userName: Joi.string().alphanum().min(3).max(30).required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string()
    .pattern(/^[0-9]{10}$/).allow(null, '').optional()
    .messages({
      'string.pattern.base': 'Mobile number must be 10 digits.'
    }),
  userPassword: Joi.string().min(8).required().messages({
    'string.min': 'Password must be at least 8 characters long.'
  }),
  country: Joi.string().valid('India', 'Other').required(),
  addressStreet: Joi.string().required(),
  addressCity: Joi.string().required(),
  addressState: Joi.string().when('country', {
    is: 'India',
    then: Joi.required(),
    otherwise: Joi.optional().allow('', null)
  }),
  addressPincode: Joi.string().when('country', {
    is: 'India',
    then: Joi.required(),
    otherwise: Joi.optional().allow('', null)
  }),
  
  referral: Joi.string().length(8).alphanum().required().messages({
    'string.length': 'Referral code must be 8 characters long.',
    'any.required': 'A valid referral code is required.'
  })
});