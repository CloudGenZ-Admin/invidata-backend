import Joi from 'joi';
export const getAllPartnersSchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

export const createPartnerSchema = Joi.object({
  userName: Joi.string().min(3).max(50).required(),
  email: Joi.string().email().required(),
  mobileNumber: Joi.string().pattern(/^[0-9]{10}$/).allow('', null).optional().messages({
    'string.pattern.base': 'Mobile number must be exactly 10 digits',
    'string.base': 'Mobile number must be a string',
  }),
  password: Joi.string().min(6).required(),
  fullName: Joi.string().min(3).max(100).optional(),
  companyName: Joi.string().max(100).optional(),
});

export const updatePartnerStatusSchema = Joi.object({
  status: Joi.string().valid('Pending', 'Approved', 'Rejected', 'Hold', 'Invited').required(),
  rejectionReason: Joi.string().allow(null, '').max(500),
});

export const updatePartnerSchema = Joi.object({
  
  userName: Joi.string().min(3).max(50).optional(),
  email: Joi.string().email().optional(),
  mobileNumber: Joi.string().pattern(/^[0-9]{10}$/).allow('', null).optional().messages({
    'string.pattern.base': 'Mobile number must be exactly 10 digits',
    'string.base': 'Mobile number must be a string',
  }),

  
  fullName: Joi.string().optional().messages({
    'string.base': 'Full name must be a string',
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
  country: Joi.string().valid('India', 'Other').optional(),
  addressState: Joi.when('country', {
    is: 'India',
    then: Joi.string().required().messages({
      'any.required': 'State is required when country is India',
    }),
    otherwise: Joi.string().allow('', null).optional(),
  }),
  addressPincode: Joi.when('country', {
    is: 'India',
    then: Joi.string().required().messages({
      'any.required': 'Pincode is required when country is India',
    }),
    otherwise: Joi.string().allow('', null).optional(),
  }),
  tier: Joi.string().valid('Silver', 'Gold', 'Platinum').optional(),
   subscriptionExpiryDate: Joi.date().allow(null, '').optional().messages({
    'date.base': 'Subscription expiry date must be a valid date',
  }),
}).options({ abortEarly: false });