import Joi from 'joi';

export const registerSchema = Joi.object({
  userName: Joi.string().min(3).max(150).required(),
  fullName: Joi.string().min(3).required(),
  mobileNumber: Joi.string().pattern(/^[0-9]{10,15}$/).allow(null, '').messages({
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


export const completeProfileSchema = Joi.object({
  fullName: Joi.string().messages({
    'string.base': 'Full name must be a string',
  }),

  mobileNumber: Joi.string().pattern(/^[0-9]{10,15}$/).allow('', null).optional().messages({
    'string.pattern.base': 'Mobile number must be between 10 and 15 digits',
    'string.base': 'Mobile number must be a string',
  }),

  altEmail: Joi.string().email().allow('', null).optional().messages({
    'string.email': 'Alternate email must be a valid email address',
    'string.base': 'Alternate email must be a string',
  }),

  whatsappNumber: Joi.string().pattern(/^\d{10}$/).allow('', null).optional().messages({
    'string.pattern.base': 'WhatsApp number must be a 10-digit number',
    'string.base': 'WhatsApp number must be a string',
  }),

  companyName: Joi.string().required().messages({
    'any.required': 'Company name is required',
    'string.base': 'Company name must be a string',
  }),

  businessType: Joi.string().valid('Proprietorship', 'Partnership', 'Pvt Ltd', 'LLP', 'Other')
    .required()
    .messages({
      'any.only': 'Business type must be one of Proprietorship, Partnership, Pvt Ltd, LLP, or Other',
      'any.required': 'Business type is required',
    }),

  gstNumber: Joi.string().allow('', null).messages({
    'string.base': 'GST number must be a string',
  }),

  panNumber: Joi.string().required().messages({
    'any.required': 'PAN number is required',
    'string.base': 'PAN number must be a string',
  }),

  companyWebsite: Joi.string().uri().allow('', null).messages({
    'string.uri': 'Company website must be a valid URL',
    'string.base': 'Company website must be a string',
  }),

  addressStreet: Joi.string().required().messages({
    'any.required': 'Street address is required',
    'string.base': 'Street address must be a string',
  }),

  addressCity: Joi.string().required().messages({
    'any.required': 'City is required',
    'string.base': 'City must be a string',
  }),

  country: Joi.string().required().messages({
    'any.required': 'Country is required',
    'string.base': 'Country must be a string',
  }),

  addressState: Joi.string().when('country', {
    is: 'India',
    then: Joi.string().required(),
    otherwise: Joi.string().optional().allow('', null),
  }).messages({
    'any.required': 'State is required when country is India.',
    'string.base': 'State must be a string',
  }),

  addressPincode: Joi.string().when('country', {
    is: 'India',
    then: Joi.string().required(),
    otherwise: Joi.string().optional().allow('', null),
  }).messages({
    'any.required': 'Pincode is required when country is India.',
    'string.base': 'Pincode must be a string',
  }),


  tier: Joi.string().valid('Silver', 'Gold', 'Platinum').required().messages({
    'any.only': 'Tier must be one of Tier1, Tier2, or Tier3',
    'any.required': 'Tier is required',
  }),

}).options({ abortEarly: false });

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


export const partnerForgotPasswordSchema = Joi.object({
  identifier: Joi.string().required()
});

export const partnerVerifyOTPAndResetSchema = Joi.object({
  identifier: Joi.string().required(),
  emailOtp: Joi.string().length(6).pattern(/^\d+$/).required().messages({
    'string.length': 'Email OTP must be 6 digits.',
    'string.pattern.base': 'Email OTP must be numeric.',
    'any.required': 'Email OTP is required.'
  }),
  mobileOtp: Joi.string().length(6).pattern(/^\d+$/).allow(null, '').messages({
    'string.length': 'Mobile OTP must be 6 digits.',
    'string.pattern.base': 'Mobile OTP must be numeric.'
  }),
  newPassword: Joi.string().min(8).max(30).required().messages({
    'string.min': 'Password must be at least 8 characters long.',
    'any.required': 'New password is required.'
  })
});


export const generateReferralSchema = Joi.object({
  clientEmail: Joi.string().email().required().messages({
    'string.email': 'Please provide a valid email address for the client.',
    'any.required': 'Client email is required.'
  })
});

export const updatePartnerProfileSchema = Joi.object({
  fullName: Joi.string().optional().messages({
    'string.base': 'Full name must be a string',
  }),
  mobileNumber: Joi.string().pattern(/^\d{10}$/).allow('', null).optional().messages({
    'string.pattern.base': 'Mobile number must be exactly 10 digits',
    'string.base': 'Mobile number must be a string',
  }),
  altEmail: Joi.string().email().allow('', null).optional().messages({
    'string.email': 'Alternate email must be a valid email address',
  }),
  whatsappNumber: Joi.string().pattern(/^\d{10,15}$/).allow('', null).optional().messages({
    'string.pattern.base': 'WhatsApp number must be a valid number',
  }),
  companyName: Joi.string().optional().messages({
    'string.base': 'Company name must be a string',
  }),
  businessType: Joi.string()
    .valid('Proprietorship', 'Partnership', 'Pvt Ltd', 'LLP', 'Other')
    .optional()
    .messages({
      'any.only': 'Business type must be one of Proprietorship, Partnership, Pvt Ltd, LLP, or Other',
    }),
  gstNumber: Joi.string().allow('', null).optional(),
  panNumber: Joi.string().optional(),
  companyWebsite: Joi.string().uri().allow('', null).optional().messages({
    'string.uri': 'Company website must be a valid URL',
  }),
  addressStreet: Joi.string().optional(),
  addressCity: Joi.string().optional(),
  country: Joi.string().optional(),
  addressState: Joi.string().optional(),
  addressPincode: Joi.string().optional(),
}).options({ abortEarly: false });

export const resendReferralSchema = Joi.object({
  clientEmail: Joi.string().email().required().messages({
    'string.empty': 'Client email is required.',
    'string.email': 'Please provide a valid email address.',
  }),
});

export const unlinkClientSchema = Joi.object({
  clientID: Joi.number().integer().positive().required().messages({
    'number.base': 'Client ID must be a valid number.',
    'number.integer': 'Client ID must be an integer.',
    'number.positive': 'Client ID must be a positive number.',
    'any.required': 'Client ID is a required field.'
  })
});


export const changePasswordSchema = Joi.object({
  oldPassword: Joi.string().required(),
  newPassword: Joi.string().min(6).required()
});