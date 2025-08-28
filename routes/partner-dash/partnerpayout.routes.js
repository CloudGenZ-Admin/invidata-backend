import express from 'express';
import * as payoutController from '../../controllers/partner-dash/partnerpayout.controller.js';
import { protectPartner } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import * as payoutValidator from '../../validators/partnerpayout.validator.js';

const router = express.Router();

router.get(
  '/commissions/client-history',
  protectPartner,
  validate(payoutValidator.clientCommissionHistorySchema),
  payoutController.getClientCommissionHistory
);

router.post(
  '/payouts/generate',
  protectPartner,
  validate(payoutValidator.monthlyPayoutSchema),
  payoutController.generateMonthlyPayout
);

router.get(
  '/commissions',
  protectPartner,
  validate(payoutValidator.commissionViewSchema),
  payoutController.getPartnerCommissions
);

router.post(
  '/submit',
  protectPartner,
  validate(payoutValidator.submitPayoutRequestSchema),
  payoutController.submitPayoutRequest
);

export default router;