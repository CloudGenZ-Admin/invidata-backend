import Joi from "joi";

export const createOrUpdateSystemConfigSchema = Joi.object({
  clientAnnualFee: Joi.number().min(0).required(),
  clientMonthlyFee: Joi.number().min(0).required(),

  partnerPlans: Joi.object().pattern(
    Joi.string(), 
    Joi.object({
      directCommission: Joi.number().min(0).required(),
      repeatCommission: Joi.number().min(0).required(),
      subCommission: Joi.number().min(0).required(),
      joiningFee: Joi.number().min(0).required(),       
      annualFee: Joi.number().min(0).required(),       
      tenureYears: Joi.number().min(0).required()      
    })
  ).required(),

  maxDiscountPercentage: Joi.number().min(0).max(100).required(),
  maxDiscountAmount: Joi.number().min(0).required(),
});