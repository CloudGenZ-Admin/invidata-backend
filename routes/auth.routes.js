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
  requestLoginOTP,
  verifyLoginOTP,
  requestResetOTP,
  verifyResetOTPAndSetPassword,
  registerWithReferral

  
} from '../controllers/auth.controller.js';

import { validate } from '../middlewares/validate.middleware.js';
import { loginRateLimiter } from '../middlewares/rateLimit.middleware.js';
import { registerSchema, loginSchema, otpVerifySchema , loginOtpRequestSchema,
  loginOtpVerifySchema , resetOTPRequestSchema, resetOTPVerifySchema,registerWithReferralSchema } from '../validators/auth.validator.js';

const router = express.Router();

// Signup & OTP
router.post('/register', validate(registerSchema), register);
router.post('/verify-email-otp', validate(otpVerifySchema), verifyEmailOTP);
router.post('/verify-mobile-otp', validate(otpVerifySchema), verifyMobileOTP);
router.post('/resend-email-otp', resendEmailOTP);
router.post('/resend-mobile-otp', resendMobileOTP);

router.post('/login-otp', loginRateLimiter, validate(loginOtpRequestSchema), requestLoginOTP);
router.post('/verify-login-otp', loginRateLimiter, validate(loginOtpVerifySchema), verifyLoginOTP);


// Login
router.post('/login', loginRateLimiter, validate(loginSchema), login);

// Token Management
router.post('/refresh', refresh);
router.post('/logout', logout);

// Reset Password 
router.post('/reset/request-otp', validate(resetOTPRequestSchema), requestResetOTP);
router.post('/reset/verify-otp', validate(resetOTPVerifySchema), verifyResetOTPAndSetPassword);

// To get profile 


router.post('/register-with-referral', validate(registerWithReferralSchema), registerWithReferral);

export default router;
