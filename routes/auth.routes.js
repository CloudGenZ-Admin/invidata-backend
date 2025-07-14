import express from 'express';
import {
  createUser,
  loginUser,
  verify2FA,
  logoutUser,
  refreshTokenController,
  verifySignupOTP
} from '../controllers/auth.controller.js';

import { validate } from '../middlewares/validate.middleware.js';
import { loginRateLimiter } from '../middlewares/rateLimit.middleware.js';
import {
  registerSchema,
  loginSchema,
  otpVerifySchema
} from '../validators/auth.validator.js';

const router = express.Router();

router.post('/register', validate(registerSchema), createUser);
router.post('/login', loginRateLimiter, validate(loginSchema), loginUser);
router.post('/2fa/verify', validate(otpVerifySchema), verify2FA);
router.post('/refresh', refreshTokenController);
router.post('/logout', logoutUser);
router.post('/verify-otp', validate(otpVerifySchema), verifySignupOTP);

export default router;
