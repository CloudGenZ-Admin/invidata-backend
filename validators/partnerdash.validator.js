import Joi from 'joi';

export const createSubDistributorSchema = Joi.object({
    userName: Joi.string().min(3).max(150).required(),
    fullName: Joi.string().min(3).required(),
    mobileNumber: Joi.string().pattern(/^[0-9]{10,15}$/).required(),
    email: Joi.string().email().required(),
    password: Joi.string().min(8).required().messages({
        'string.min': 'Password must be at least 8 characters long.'
    }),
    tierID: Joi.number().integer().valid(1, 2, 3).required().messages({
        'any.only': 'Tier ID must be 1 (Silver), 2 (Gold), or 3 (Platinum).'
    })
});

export const updateSubDistributorSchema = Joi.object({
    tierID: Joi.number().integer().valid(1, 2, 3).optional(),
    status: Joi.string().valid('Pending', 'Approved', 'Rejected', 'Hold', 'Deactivated').optional()
}).min(1).messages({
    'object.min': 'At least one field (tierID or status) must be provided for update.'
});