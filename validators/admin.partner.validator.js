import Joi from 'joi';

export const getAllPartnersSchema = Joi.object({
  search: Joi.string().allow('', null),
  status: Joi.string().valid('Pending', 'Approved', 'Rejected', 'Hold', 'Invited'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

export const createPartnerSchema = Joi.object({
  userName: Joi.string().min(3).max(50).required(),
  email: Joi.string().email().required(),
  mobileNumber: Joi.string().pattern(/^[0-9]{10,15}$/).required(),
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
  mobileNumber: Joi.string().pattern(/^[0-9]{10,15}$/).optional(),
  fullName: Joi.string().min(3).max(100).optional(),
  companyName: Joi.string().max(100).optional(),
});
