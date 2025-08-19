import express from 'express';
import * as adminController from '../../controllers/admin/admin.management.js';
import { verifyAdminAccessToken, isSuperAdmin } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import * as adminValidator from '../../validators/admin.validator.js';
import * as permissionValidator from '../../validators/admin.permission.validator.js';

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

// Permition Routes Controllers 
router.post(
  '/permissions',
  verifyAdminAccessToken,
  isSuperAdmin,
  validate(permissionValidator.createOrUpdatePermissionSchema),
  adminController.upsertPermissions
);

// Get all permissions
router.get(
  '/permissions',
  verifyAdminAccessToken,
  isSuperAdmin,
  adminController.getAllPermissions
);


router.get('/dashboard-stats', verifyAdminAccessToken, adminController.getAdminDashboardStats);



export default router;