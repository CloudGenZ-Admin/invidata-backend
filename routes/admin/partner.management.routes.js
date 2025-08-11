import express from 'express';
import * as partnerController from '../../controllers/admin/partner.managment.js';
import { verifyAdminAccessToken, isSuperAdmin } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = express.Router();


router.get(
  '/partners/dashboard-stats',
  verifyAdminAccessToken,
  partnerController.getPartnerDashboardStats
);


router.get(
  '/partners',
  verifyAdminAccessToken,
  validate(partnerValidator.getAllPartnersSchema),
  partnerController.getAllPartners
);

router.get(
  '/partners/:id',
  verifyAdminAccessToken,
  partnerController.getPartnerById
);


router.post(
  '/partners',
  verifyAdminAccessToken,
  isSuperAdmin,
  validate(partnerValidator.createPartnerSchema),
  partnerController.createPartnerByAdmin
);


router.patch(
  '/partners/:id/status',
  verifyAdminAccessToken,
  validate(partnerValidator.updatePartnerStatusSchema),
  partnerController.updatePartnerStatus
);


router.patch(
  '/partners/:id',
  verifyAdminAccessToken,
  isSuperAdmin,
  validate(partnerValidator.updatePartnerSchema),
  partnerController.updatePartnerByAdmin
);

// Delete partner
router.delete(
  '/partners/:id',
  verifyAdminAccessToken,
  isSuperAdmin,
  partnerController.deletePartnerByAdmin
);

export default router;
