import Joi from 'joi';

export const createOrUpdatePermissionSchema = Joi.object({
  permissions: Joi.array()
    .items(
      Joi.object({
       
        entityType: Joi.string().valid(
          'Client', 
          'Partner', 
          'Coupon', 
          'SystemConfiguration', 
          'Admin',
          'Commission'
        ).required(),
        canCreate: Joi.boolean().default(false),
        canUpdate: Joi.boolean().default(false),
        canDelete: Joi.boolean().default(false),
      })
    )
    .min(1)
    .required()
});