import Joi from 'joi';

export const registerSchema = Joi.object({
  fullName: Joi.string().min(3).required(),
  mobileNumber: Joi.string().pattern(/^[0-9]{10,15}$/).required().messages({
    'string.pattern.base': 'Mobile number must be between 10 and 15 digits.'
  }),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required().messages({
    'string.min': 'Password must be at least 8 characters long.'
  }),
  altEmail: Joi.string().email().allow('', null),
  whatsappNumber: Joi.string().pattern(/^[0-9]{10,15}$/).allow('', null),
});

export const loginSchema = Joi.object({
  identifier: Joi.alternatives().try(
    Joi.string().email(),        
    Joi.string().pattern(/^[0-9]{7,15}$/), 
    Joi.string().min(3).max(150) 
  ).required(),
  
  password: Joi.string().required()
});
  

export const otpVerifySchema = Joi.object({
  email: Joi.string().email().required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required().messages({
      'string.length': 'OTP must be 6 digits.',
      'string.pattern.base': 'OTP must only contain numbers.'
  })
});

// Validator for the second part of the signup
export const completeProfileSchema = Joi.object({
    companyName: Joi.string().required(),
    businessType: Joi.string().valid('Proprietorship', 'Partnership', 'Pvt_Ltd', 'LLP', 'Other').required(),
    gstNumber: Joi.string().allow('', null),
    panNumber: Joi.string().required(),
    companyWebsite: Joi.string().uri().allow('', null),
    addressStreet: Joi.string().required(),
    addressCity: Joi.string().required(),
    addressState: Joi.string().required(),
    addressPincode: Joi.string().required(),
});

export const twoFaVerifySchema = Joi.object({
  email: Joi.string().email().required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required().messages({
    'string.length': 'OTP must be 6 digits.',
    'string.pattern.base': 'OTP must only contain numbers.'
  })
}); 

export const emailOtpSchema = Joi.object({
  email: Joi.string().email().required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required().messages({
    'string.length': 'OTP must be 6 digits.',
    'string.pattern.base': 'OTP must only contain numbers.'
  })
});

export const mobileOtpSchema = Joi.object({
  mobileNumber: Joi.string().pattern(/^[0-9]{10,15}$/).required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required().messages({
    'string.length': 'OTP must be 6 digits.',
    'string.pattern.base': 'OTP must only contain numbers.'
  })
});



export const loginOtpRequestSchema = Joi.object({
  identifier: Joi.string().required().messages({
    "any.required": "Email/Mobile/Name is required"
  })
});

export const loginOtpVerifySchema = Joi.object({
  identifier: Joi.string().required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required().messages({
    "string.length": "OTP must be 6 digits",
    "string.pattern.base": "OTP must contain only digits"
  })
});
