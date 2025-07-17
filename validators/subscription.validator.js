
import Joi from 'joi';

export const createSubscriptionSchema = Joi.object({
  planID: Joi.number().integer().required(),
  productID: Joi.number().integer().required()
});

export const cancelSubscriptionSchema = Joi.object({
  usersubscriptionID: Joi.number().integer().required()
});
