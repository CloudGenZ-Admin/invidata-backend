import express from 'express';
import * as adminController from '../../controllers/admin/admin.management.js';
import { verifyAdminAccessToken, isSuperAdmin } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import * as adminValidator from '../../validators/admin.validator.js';

const router = express.Router();

// Login Admin / Superadmin

router.post('/refresh-token', adminController.refreshAdminToken);

router.post(
  '/login',
  validate(adminValidator.loginSchema),
  adminController.adminLogin 
);

// Admin Management Routes
router.post(
  '/admins',
  verifyAdminAccessToken,
  isSuperAdmin,
  validate(adminValidator.createAdminSchema),
  adminController.createAdmin
);

router.get(
  '/admins',
  verifyAdminAccessToken,
  isSuperAdmin,
  adminController.getAllAdmins
);

router.patch(
  '/admins/permissions',
  verifyAdminAccessToken,
  isSuperAdmin,
  validate(adminValidator.bulkPermissionsUpdateSchema),
  adminController.updateAllAdminsPermissions
);

router.patch(
  '/admins/:id',
  verifyAdminAccessToken,
  isSuperAdmin,
  validate(adminValidator.updateAdminSchema),
  adminController.updateAdmin
);

router.delete(
  '/admins/:id',
  verifyAdminAccessToken,
  isSuperAdmin,
  adminController.deleteAdmin
);


export default router;