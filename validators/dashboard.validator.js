import Joi from 'joi';

export const updateProfileSchema = Joi.object({
  userFullname: Joi.string().min(3).optional(),
  userEmail: Joi.string().email().optional(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).allow('', null).optional().messages({
    'string.pattern.base': 'Mobile number must be 10 digits.'
  }),
  addressStreet: Joi.string().max(255).allow('', null),
  addressCity: Joi.string().max(100).allow('', null),
  addressState: Joi.string().max(100).allow('', null),
  addressPincode: Joi.string().max(15).allow('', null),

});

export const addSubUserSchema = Joi.object({
  userFullname: Joi.string().min(3).required(),
  userName: Joi.string().alphanum().min(3).max(30).required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).allow('', null).optional().messages({
    'string.pattern.base': 'Mobile number must be exactly 10 digits',
    'string.base': 'Mobile number must be a string',
  }),
  userPassword: Joi.string().min(8).required().messages({
    'string.min': 'Password must be at least 8 characters long.'
  }),

});

export const updateSubUserSchema = Joi.object({
  userFullname: Joi.string().min(3).optional(),
  userName: Joi.string().alphanum().min(3).max(30).optional(),
  userEmail: Joi.string().email().optional(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).allow('', null).optional().messages({
    'string.pattern.base': 'Mobile number must be exactly 10 digits',
    'string.base': 'Mobile number must be a string',
  }),
});

export const changePasswordSchema = Joi.object({
    newPassword: Joi.string().min(8).required().messages({
      'string.min': 'New password must be at least 8 characters long.'
  }),
    oldPassword: Joi.string().min(8).required().messages({
      'string.min': 'Old password.'
  }),
  
});

export const changeSubUserPasswordSchema = Joi.object({
  oldPassword: Joi.string().required(),
  newPassword: Joi.string().min(6).required()
});

export const toggleBlockSubUserSchema = Joi.object({
  action: Joi.string().valid("block", "unblock").required().messages({
    "any.only": "Action must be either 'block' or 'unblock'.",
    "any.required": "Action is required."
  })
});


export const addExistingSubUserSchema = Joi.object({
  userEmail: Joi.string().email().required().messages({
    'any.required': 'userEmail is required',
    'string.email': 'userEmail must be a valid email address',
    'string.empty': 'userEmail cannot be empty',
  }),
});


export const confirmSubUserSchema = Joi.object({
  userID: Joi.number().required().messages({
    'any.required': 'userID is required',
    'number.base': 'userID must be a number',
  }),
  ownerID: Joi.number().required().messages({
    'any.required': 'ownerID is required',
    'number.base': 'ownerID must be a number',
  }),
  action: Joi.string().valid('accept', 'cancel').required().messages({
    'any.required': 'action is required',
    'any.only': 'action must be either accept or cancel',
  }),
});