import Joi from 'joi';

export const inviteSubDistributorSchema = Joi.object({
  email: Joi.string().email().required()
});

export const registerSubDistributorSchema = Joi.object({
  fullName: Joi.string().min(3).required(),
  userName: Joi.string().min(3).max(150).required(),
  mobileNumber: Joi.string().pattern(/^[0-9]{10,15}$/).allow(null, '').optional(),
  password: Joi.string().min(8).required(),
  email: Joi.string().email().required(),
  referralCode: Joi.string().required()
});