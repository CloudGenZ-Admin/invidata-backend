import express from 'express';
import {
  register,
  login,
  verify2FA,
  logout,
  refresh,
  verifySignupOTP,
  resendSignupOTP
} from '../controllers/auth.controller.js';
import { validate } from '../middlewares/validate.middleware.js';
import { loginRateLimiter } from '../middlewares/rateLimit.middleware.js';
import {
  registerSchema,
  loginSchema,
  otpVerifySchema
} from '../validators/auth.validator.js';

const router = express.Router();

router.post('/register', validate(registerSchema), register);
router.post('/verify-otp', validate(otpVerifySchema), verifySignupOTP);
router.post('/login', loginRateLimiter, validate(loginSchema), login);
router.post('/2fa/verify', validate(otpVerifySchema), verify2FA);
router.post('/refresh', refresh);
router.post('/logout', logout); // Client should send the refresh token in the Bearer header for this
router.post('/resend-otp', resendSignupOTP);

export default router;