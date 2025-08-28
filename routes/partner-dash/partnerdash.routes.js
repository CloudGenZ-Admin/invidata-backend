import express from 'express';
import * as partnerAuth from '../../controllers/partner-dash/subdash.controller.js';
import * as commissionController from '../../controllers/partner-dash/commission.controller.js';
import { validate , validateParams } from '../../middlewares/validate.middleware.js';
import { protectPartner } from '../../middlewares/auth.middleware.js';
import * as partnerValidator from '../../validators/partnerdash.validator.js';
import * as couponValidator from '../../validators/admin.coupon.validator.js';
const router = express.Router();


router.post(
    '/sub-distributors',
    protectPartner,
    validate(partnerValidator.inviteSubDistributorSchema),
    partnerAuth.inviteSubDistributor
);

router.post(
  "/register-with-referral",
  validate(partnerValidator.registerSubDistributorSchema),
  partnerAuth.registerSubDistributor
);

router.delete(
    '/sub-distributors/:subDistributorId',
    protectPartner,
    partnerAuth.deleteSubDistributor
);


router.get(
  "/sub-distributors/list",
  protectPartner,
  partnerAuth.listSubDistributors
);


router.get(
    '/sub-distributors/sales',
    protectPartner,
    partnerAuth.listSubDistributorsWithSales
);


router.get(
    '/partner/sales',
    protectPartner,
    partnerAuth.getDashboardData
);


// Coupons
router.post(
  '/coupons/create',
   protectPartner,
  validate(couponValidator.partnerCreateCouponSchema),
   partnerAuth.createCoupon
);


router.get(
  '/coupons',
 protectPartner,
   partnerAuth.getMyCoupons
);



router.delete(
  '/coupons/:id',
 protectPartner,
  validateParams(couponValidator.couponIdParamSchema),
   partnerAuth.deleteMyCoupon
);

// Commission Management Routes
router.get(
  '/commissions',
  protectPartner,
  commissionController.getPartnerCommissions
);

router.post(
  '/commissions/:commissionId/submit-receipt',
  protectPartner,
  commissionController.submitReceipt
);

export default router;