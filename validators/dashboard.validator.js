import Joi from 'joi';

export const updateProfileSchema = Joi.object({
  userFullname: Joi.string().min(3).optional(),
  address: Joi.string().allow('').optional()
});

export const addSubUserSchema = Joi.object({
  userFullname: Joi.string().min(3).required(),
  userName: Joi.string().alphanum().min(3).max(30).required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).required().messages({
    'string.pattern.base': 'Mobile number must be 10 digits.'
  }),
  userPassword: Joi.string().min(8).required().messages({
    'string.min': 'Password must be at least 8 characters long.'
  }),
  address: Joi.string().allow('', null)
});

export const updateSubUserSchema = Joi.object({
  userFullname: Joi.string().min(3).optional(),
  address: Joi.string().allow('').optional()
});

export const changePasswordSchema = Joi.object({
    newPassword: Joi.string().min(8).required().messages({
      'string.min': 'New password must be at least 8 characters long.'
  }),
    oldPassword: Joi.string().min(8).required().messages({
      'string.min': 'Old password.'
  }),
  
});