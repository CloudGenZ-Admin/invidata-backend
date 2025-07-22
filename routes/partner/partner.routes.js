import express from 'express';
import * as partnerController from '../../controllers/partner/partner.controller.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { protectPartner } from '../../middlewares/auth.middleware.js';
import * as partnerValidator from '../../validators/partner.validator.js';

const router = express.Router();


router.post(
    '/register',
    validate(partnerValidator.registerSchema),
    partnerController.register
);


router.post(
    '/verify-otp',
    validate(partnerValidator.otpVerifySchema),
    partnerController.verifyOtp
);


router.post(
    '/login',
    validate(partnerValidator.loginSchema),
    partnerController.login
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
    protectPartner, // Middleware to ensure partner is logged in
    validate(partnerValidator.completeProfileSchema),
    partnerController.completeProfile
);

router.post('/logout', partnerController.logout);

export default router;