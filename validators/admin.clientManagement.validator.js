import Joi from 'joi';


export const createClientSchema = Joi.object({
  userFullname: Joi.string().required(),
  userName: Joi.string().alphanum().min(3).max(30).required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string().pattern(/^[0-9]{10,15}$/).required(),
  userPassword: Joi.string().min(6).required(),
  partnerID: Joi.number().integer().optional().allow(null, ''), // Optional: Link to a partner on creation
  addressStreet: Joi.string().optional().allow('', null),
  addressCity: Joi.string().optional().allow('', null),
  addressState: Joi.string().optional().allow('', null),
  addressPincode: Joi.string().optional().allow('', null),
});


export const updateClientSchema = Joi.object({
  userFullname: Joi.string().optional(),
  userName: Joi.string().alphanum().min(3).max(30).optional(),
  userMobile: Joi.string().pattern(/^[0-9]{10,15}$/).optional(),
  addressStreet: Joi.string().optional().allow('', null),
  addressCity: Joi.string().optional().allow('', null),
  addressState: Joi.string().optional().allow('', null),
  addressPincode: Joi.string().optional().allow('', null),
  isVerified: Joi.boolean().optional(), 
  registrationStatus: Joi.string().valid('Invited', 'Completed').optional()
}).min(1);


export const assignClientSchema = Joi.object({
    userID: Joi.number().integer().required(),
    partnerID: Joi.number().integer().required()
});