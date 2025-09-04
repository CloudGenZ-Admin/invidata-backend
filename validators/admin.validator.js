import Joi from 'joi';

export const permissionSchema = Joi.object({
  entityType: Joi.string().valid('Client', 'Partner').required(),
  canCreate: Joi.boolean().default(false),
  canUpdate: Joi.boolean().default(false),
  canDelete: Joi.boolean().default(false),
});



export const loginSchema = Joi.object({
  userEmail: Joi.string().email().trim(),
  userName: Joi.string().alphanum().min(3).max(30).trim(),
  password: Joi.string().required(),
})
.xor('userEmail', 'userName') 
.messages({
  'object.xor': 'Please provide either a userEmail or a userName, but not both.'
});

export const createAdminSchema = Joi.object({
  userFullname: Joi.string().required(),
  userName: Joi.string().required(),
  userEmail: Joi.string().email().required(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).required(),
  password: Joi.string().min(6).required(),
  userType: Joi.string().valid('Admin', 'SuperAdmin').default('Admin')
});

export const updateAdminSchema = Joi.object({
  userFullname: Joi.string().optional(),
  userName: Joi.string().optional(),
  userEmail: Joi.string().email().optional(),
  userMobile: Joi.string().pattern(/^[0-9]{10}$/).optional(),
  password: Joi.string().min(6).optional(),
  userType: Joi.string().valid('Admin', 'SuperAdmin').optional()
});

export const blockUnblockSchema = Joi.object({
  action: Joi.string()
    .valid("block", "unblock")
    .required()
    .messages({
      "any.only": "Action must be either 'block' or 'unblock'",
      "string.empty": "Action is required",
    }),
});




export const idParamSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    'number.base': 'ID must be a number',
    'number.integer': 'ID must be an integer',
    'number.positive': 'ID must be a positive number',
    'any.required': 'ID is required',
  }),
});