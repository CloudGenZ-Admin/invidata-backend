import express from 'express';
import * as partnerController from '../../controllers/admin/partner.managment.js';
import { verifyAdminAccessToken, isSuperAdmin } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import * as partnerValidator from '../../validators/admin.partner.validator.js';

const router = express.Router();


router.get(
  '/partners/dashboard-stats',
  verifyAdminAccessToken,
  partnerController.getPartnerDashboardStats
);


router.get(
  '/partners/getAll',
  verifyAdminAccessToken,
  validate(partnerValidator.getAllPartnersSchema),
  partnerController.getAllPartners
);

router.get(
  '/partners/getByid/:id',
  verifyAdminAccessToken,
  partnerController.getPartnerById
);


router.post(
  '/partners/createByAdmin',
  verifyAdminAccessToken,
  isSuperAdmin,
  validate(partnerValidator.createPartnerSchema),
  partnerController.createPartnerByAdmin
);


router.patch(
  '/partners/Status/:id/status',
  verifyAdminAccessToken,
  validate(partnerValidator.updatePartnerStatusSchema),
  partnerController.updatePartnerStatus
);


router.patch(
  '/partners/update/:id',
  verifyAdminAccessToken,
  isSuperAdmin,
  validate(partnerValidator.updatePartnerSchema),
  partnerController.updatePartnerByAdmin
);


router.delete(
  '/partners/delete/:id',
  verifyAdminAccessToken,
  isSuperAdmin,
  partnerController.deletePartnerByAdmin
);

export default router;