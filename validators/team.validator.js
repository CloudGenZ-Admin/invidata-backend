import Joi from 'joi';

export const createTeamUserSchema = Joi.object({
  name: Joi.string().min(2).required(),
  email: Joi.string().email().required()
});
