import Joi from 'joi';
export const createClientSchema = Joi.object({
 
  userFullname: Joi.string().required(),
  userName: Joi.string().alphanum().min(3).max(30).required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).allow('', null).optional().messages({
    'string.pattern.base': 'Mobile number must be exactly 10 digits',
    'string.base': 'Mobile number must be a string',
  }),
  userPassword: Joi.string().min(6).required(),
  partnerID: Joi.number().integer().optional().allow(null), 
  addressStreet: Joi.string().optional().allow('', null),
  addressCity: Joi.string().optional().allow('', null),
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

  
  userType: Joi.string()
    .valid('Single User', 'Multiple User')
    .default('Single User')
    .messages({
      'any.only': 'userType must be either "Single User" or "Multiple User"'
    }),

  maxSubUser: Joi.number()
    .integer()
    .when('userType', {
      is: 'Multiple User',
   
      then: Joi.number().min(1).max(9).required().messages({
        'any.required': 'maxSubUser is required for a "Multiple User" plan.',
        'number.min': 'maxSubUser must be at least 1.',
        'number.max': 'maxSubUser cannot be more than 9.'
      }),
 
      otherwise: Joi.forbidden().messages({
        'any.unknown': 'maxSubUser is not allowed for a "Single User" plan.'
      })
    })
})

export const updateClientSchema = Joi.object({
  userFullname: Joi.string().optional(),
  userName: Joi.string().alphanum().min(3).max(30).optional(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).allow('', null).optional().messages({
    'string.pattern.base': 'Mobile number must be exactly 10 digits',
    'string.base': 'Mobile number must be a string',
  }),
  addressStreet: Joi.string().optional().allow('', null),
  addressCity: Joi.string().optional().allow('', null),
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
  isVerified: Joi.boolean().optional(), 
  registrationStatus: Joi.string().valid('Invited', 'Completed').optional(),
  
  userType: Joi.string().valid('Single User', 'Multiple User').optional(),
  
  maxSubUser: Joi.number().integer().min(0).max(9).optional()
    .when('userType', {
      is: 'Multiple User',
      then: Joi.number().integer().min(1).max(9).required()
        .messages({
          'any.required': 'Max Sub-Users is required for a Multiple User plan.',
          'number.min': 'Max Sub-Users must be at least 1 for a Multiple User plan.'
        }),
      otherwise: Joi.optional()
    })

}).min(1);

export const assignClientSchema = Joi.object({
    userID: Joi.number().integer().required(),
    partnerID: Joi.number().integer().required()
});

export const getActiveUsersSchema = Joi.object({
  period: Joi.string().valid('24hours', 'week', '2weeks', '30days').optional().messages({
    'any.only': 'Period must be one of: 24hours, week, 2weeks, 30days'
  }),
  search: Joi.string().optional().allow(''),
  expiryDateFrom: Joi.date().iso().optional().messages({
    'date.format': 'expiryDateFrom must be a valid ISO date format'
  }),
  expiryDateTo: Joi.date().iso().optional().messages({
    'date.format': 'expiryDateTo must be a valid ISO date format'
  }),
  page: Joi.number().integer().min(1).optional().default(1).messages({
    'number.base': 'Page must be a number',
    'number.min': 'Page must be at least 1'
  }),
  limit: Joi.number().integer().min(1).max(100).optional().default(10).messages({
    'number.base': 'Limit must be a number',
    'number.min': 'Limit must be at least 1',
    'number.max': 'Limit cannot exceed 100'
  })
});