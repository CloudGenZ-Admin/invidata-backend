import Joi from 'joi';

export const createTeamUserSchema = Joi.object({
  fullName: Joi.string().min(2).required().messages({
    'string.base': 'Full name must be a string',
    'string.min': 'Full name should have at least 2 characters',
    'any.required': 'Full name is required'
  }),
  email: Joi.string().email().required().messages({
    'string.email': 'Please provide a valid email address',
    'any.required': 'Email is required'
  }),

});
