import Joi from 'joi';

export const loginSchema = Joi.object({
  userEmail: Joi.string().email().required(), // changed from email → userEmail
  password: Joi.string().required(),
});

export const createAdminSchema = Joi.object({
  userFullname: Joi.string().required(),
  userName: Joi.string().required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).required(),
  password: Joi.string().min(6).required(),
  userType: Joi.string().valid('Admin', 'SuperAdmin').default('Admin') // added role selection
});

export const updateAdminSchema = Joi.object({
  userFullname: Joi.string().optional(),
  userName: Joi.string().optional(),
  userEmail: Joi.string().email().optional(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).optional(),
  password: Joi.string().min(6).optional(),
  userType: Joi.string().valid('Admin', 'SuperAdmin').optional() // allow role updates
});

