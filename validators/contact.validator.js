import Joi from 'joi';

export const contactFormSchema = Joi.object({
  firstName: Joi.string().required().max(50),
  lastName: Joi.string().required().max(50),
  email: Joi.string().email().required(),
  phone: Joi.string().pattern(/^[0-9]{10,15}$/).required(),
  company: Joi.string().allow(''),
  inquiry: Joi.string().valid('product', 'demo', 'partnership', 'support', 'other').required(),
  message: Joi.string().required().max(1000),
});
