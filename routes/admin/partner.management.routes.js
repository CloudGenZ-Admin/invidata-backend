import express from 'express';
import * as partnerController from '../../controllers/admin/partner.managment.js';
import { verifyAdminAccessToken, isSuperAdmin , checkPermission  } from '../../middlewares/auth.middleware.js';
import { validate  } from '../../middlewares/validate.middleware.js';
import * as partnerValidator from '../../validators/admin.partner.validator.js';
import { partnerUpload } from '../../storage/partnerStorage.js';

const router = express.Router();


router.get(
  '/partners/dashboard-stats',
  isSuperAdmin,
  verifyAdminAccessToken,
  partnerController.getPartnerDashboardStats
);

// Active Partners endpoint
router.get(
  '/partners/active-partners',
  verifyAdminAccessToken,
  isSuperAdmin,
  partnerController.getActivePartners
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
  verifyAdminAccessToken,
  isSuperAdmin,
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
  partnerUpload,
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






export default router;