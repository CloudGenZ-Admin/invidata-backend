import express from 'express';
import * as partnerController from '../../controllers/admin/partner.managment.js';
import { verifyAdminAccessToken, isSuperAdmin , checkPermission , protectPartner } from '../../middlewares/auth.middleware.js';
import { validate , validateParams } from '../../middlewares/validate.middleware.js';
import * as partnerValidator from '../../validators/admin.partner.validator.js';
import * as couponValidator from '../../validators/admin.coupon.validator.js';
const router = express.Router();


router.get(
  '/partners/dashboard-stats',
  isSuperAdmin,
  verifyAdminAccessToken,
  partnerController.getPartnerDashboardStats
);


router.get(
  '/partners/getAll',
  verifyAdminAccessToken,
  isSuperAdmin,
  validate(partnerValidator.getAllPartnersSchema),
  partnerController.getAllPartners
);

router.get(
  '/partners/getByid/:id',
  isSuperAdmin,
  verifyAdminAccessToken,
  partnerController.getPartnerById
);

// Done
router.post(
  '/partners/createByAdmin',
  verifyAdminAccessToken,
  checkPermission('Partner', 'create'),
  validate(partnerValidator.createPartnerSchema),
  partnerController.createPartnerByAdmin
);


// Done
router.patch(
  '/partners/Status/:id/status',
  verifyAdminAccessToken,
   checkPermission('Partner', 'create'),
  validate(partnerValidator.updatePartnerStatusSchema),
  partnerController.updatePartnerStatus
);


router.patch(
  '/partners/update/:id',
  verifyAdminAccessToken,
 checkPermission('Partner', 'update'),
  validate(partnerValidator.updatePartnerSchema),
  partnerController.updatePartnerByAdmin
);


router.delete(
  '/partners/delete/:id',
  verifyAdminAccessToken,
   checkPermission('Partner', 'delete'),
  partnerController.deletePartnerByAdmin
);
// Coupons
router.post(
  '/coupons/create',
   protectPartner,
  validate(couponValidator.partnerCreateCouponSchema),
  partnerController.createCoupon
);


router.get(
  '/coupons',
 protectPartner,
  partnerController.getMyCoupons
);



router.delete(
  '/coupons/:id',
 protectPartner,
  validateParams(couponValidator.couponIdParamSchema),
  partnerController.deleteMyCoupon
);


export default router;