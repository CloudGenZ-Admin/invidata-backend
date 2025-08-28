import Joi from 'joi';

export const clientCommissionHistorySchema = Joi.object({
  clientID: Joi.number().integer().optional(),
  month: Joi.number().integer().min(1).max(12).optional(),
  year: Joi.number().integer().min(2000).max(2100).optional()
});

export const monthlyPayoutSchema = Joi.object({
  month: Joi.number().integer().min(1).max(12).required(),
  year: Joi.number().integer().min(2000).max(2100).required()
});

export const commissionViewSchema = Joi.object({
  month: Joi.number().integer().min(1).max(12).optional(),
  year: Joi.number().integer().min(2000).max(2100).optional(),
  invoiceType: Joi.string().valid('First', 'Subsequent').optional()
});
