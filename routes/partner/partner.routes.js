import express from 'express';
import * as partnerAuth from '../../controllers/partner/partner.controller.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { protectPartner } from '../../middlewares/auth.middleware.js';
import * as partnerValidator from '../../validators/partner.validator.js';

import { partnerUpload } from '../../storage/partnerStorage.js';
import { loginRateLimiter } from '../../middlewares/rateLimit.middleware.js';

const router = express.Router();


router.post('/register', validate(partnerValidator.registerSchema), partnerAuth.register);
router.post('/verify-email-otp', validate(partnerValidator.emailOtpSchema), partnerAuth.verifyEmailOtp);
router.post('/verify-mobile-otp', validate(partnerValidator.mobileOtpSchema), partnerAuth.verifyMobileOtp);
router.post('/resend-email-otp', partnerAuth.resendEmailOtp);
router.post('/resend-mobile-otp', partnerAuth.resendMobileOtp);
router.post('/login', validate(partnerValidator.loginSchema), partnerAuth.login);
router.post('/refresh', partnerAuth.refresh);
router.post('/logout', partnerAuth.logout);
router.get('/me', protectPartner, partnerAuth.getMe);


router.post(
  "/login/request-otp",
  loginRateLimiter,
  validate(partnerValidator.loginOtpRequestSchema),
  partnerAuth.requestLoginOtp
);

router.post(
  "/login/verify-otp",
  loginRateLimiter,
  validate(partnerValidator.loginOtpVerifySchema),
  partnerAuth.verifyLoginOtp
);


// router.post(
//     '/2fa/verify',
//     validate(partnerValidator.twoFaVerifySchema),
//     partnerController.verify2FA
// );

// @route   PUT /api/partners/complete-profile
// @desc    Fill in remaining details after first login
// @access  Private (Partner must be logged in)
router.put(
  '/complete-profile',
  protectPartner,
  partnerUpload,
  validate(partnerValidator.completeProfileSchema),
  partnerAuth.completeProfile
);


router.post(
  '/forgot-password/request-otp',
  validate(partnerValidator.partnerForgotPasswordSchema),
  partnerAuth. requestPartnerResetOtp
);

router.post(
  '/forgot-password/verify-and-reset',
  validate(partnerValidator.partnerVerifyOTPAndResetSchema),
  partnerAuth.verifyPartnerOtpAndResetPassword
);

router.post('/generate-referral', protectPartner, validate(partnerValidator.generateReferralSchema),  partnerAuth.generateReferral);
router.get('/referral-history', protectPartner,partnerAuth.getReferralHistory);


router.get('/profile-get', protectPartner, partnerAuth.getPartnerProfile);
router.put(
    '/profile-update',
    protectPartner,
    partnerUpload, // Handles 'panFile' and 'incorporationFile' uploads
    validate(partnerValidator.updatePartnerProfileSchema),
    partnerAuth.updatePartnerProfile
);

router.post(
    '/resend-referral',
    protectPartner,
    validate(partnerValidator.resendReferralSchema),
    partnerAuth.resendReferralInvitation
);





export default router;