import express from 'express';
import * as adminController from '../controllers/admin.controller.js';
import { validate } from '../middlewares/validator.middleware.js';
import * as adminValidator from '../validators/admin.validator.js';

const router = express.Router();


router.post(
    '/login',
    validate(adminValidator.loginSchema),
    adminController.login
);

export default router;