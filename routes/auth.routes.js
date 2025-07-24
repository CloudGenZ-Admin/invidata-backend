import express from 'express';
import {
  register,
  login,
  verifyEmailOTP,
  verifyMobileOTP,
  resendEmailOTP,
  resendMobileOTP,
  refresh,
  logout,
} from '../controllers/auth.controller.js';

import { validate } from '../middlewares/validate.middleware.js';
import { loginRateLimiter } from '../middlewares/rateLimit.middleware.js';
import { registerSchema, loginSchema, otpVerifySchema } from '../validators/auth.validator.js';

const router = express.Router();

// Signup & OTP
router.post('/register', validate(registerSchema), register);
router.post('/verify-email-otp', validate(otpVerifySchema), verifyEmailOTP);
router.post('/verify-mobile-otp', validate(otpVerifySchema), verifyMobileOTP);
router.post('/resend-email-otp', resendEmailOTP);
router.post('/resend-mobile-otp', resendMobileOTP);

// Login
router.post('/login', loginRateLimiter, validate(loginSchema), login);

// Token Management
router.post('/refresh', refresh);
router.post('/logout', logout);

export default router;
