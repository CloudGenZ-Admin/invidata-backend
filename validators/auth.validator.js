import Joi from 'joi';

export const registerSchema = Joi.object({
  userName: Joi.string().alphanum().min(3).max(30).required(),
  userFullname: Joi.string().min(3).required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).required().messages({
    'string.pattern.base': 'Mobile number must be 10 digits.'
  }),
  userPassword: Joi.string().min(8).required().messages({
    'string.min': 'Password must be at least 8 characters long.'
  }),


  addressStreet: Joi.string().max(255).allow('', null),
  addressCity: Joi.string().max(100).allow('', null),
  addressState: Joi.string().max(100).allow('', null),
  addressPincode: Joi.string().max(15).allow('', null),
  
  // Optional fields
  referral: Joi.string().allow('', null) // <-- allow optional referral field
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
  mobileOtp: Joi.string().length(6).pattern(/^[0-9]+$/).required(),
  newPassword: Joi.string().min(8).required()
});

export const registerWithReferralSchema = Joi.object({
  userFullname: Joi.string().min(3).required(),
  userName: Joi.string().alphanum().min(3).max(30).required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).required().messages({
    'string.pattern.base': 'Mobile number must be 10 digits.'
  }),
  userPassword: Joi.string().min(8).required().messages({
    'string.min': 'Password must be at least 8 characters long.'
  }),
  addressStreet: Joi.string().required(),
  addressCity: Joi.string().required(),
  addressState: Joi.string().required(),
  addressPincode: Joi.string().required(),
  // referral field yahan zaroori hai
  referral: Joi.string().length(8).alphanum().required().messages({
      'string.length': 'Referral code must be 8 characters long.',
      'any.required': 'A valid referral code is required.'
  })
});

