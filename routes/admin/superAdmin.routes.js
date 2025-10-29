import express from 'express';
import * as adminController from '../../controllers/admin/admin.management.js';
import { verifyAdminAccessToken, isSuperAdmin , isAdmin, checkPermission } from '../../middlewares/auth.middleware.js';
import { validate , validateParams} from '../../middlewares/validate.middleware.js';
import * as adminValidator from '../../validators/admin.validator.js';
import * as permissionValidator from '../../validators/admin.permission.validator.js';
import * as couponValidator from '../../validators/admin.coupon.validator.js';
const router = express.Router();

// Login Admin / Superadmin

router.post('/refresh-token', adminController.refreshAdminToken);

router.post(
  '/login',
  validate(adminValidator.loginSchema),
  adminController.adminLogin 
);

router.post(
  '/logout',
  verifyAdminAccessToken,
  adminController.adminLogout
);

// Admin Management Routes
router.post(
  '/admins',
  verifyAdminAccessToken,
  isSuperAdmin,
  checkPermission('Admin', 'create'),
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
  checkPermission('Admin', 'update'),
  validate(adminValidator.updateAdminSchema),
  adminController.updateAdmin
);

router.delete(
  '/admins/:id',
  verifyAdminAccessToken,
  isSuperAdmin,
  checkPermission('Admin', 'delete'),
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

// CouponCode

router.post(
  '/coupons/create',
  verifyAdminAccessToken,
  checkPermission('Coupon', 'create'),
  validate(couponValidator.adminCreateCouponSchema),
  adminController.createCoupon
);


router.get(
  '/coupons/all',
  verifyAdminAccessToken,
  adminController.getAllCoupons
);



router.delete(
  '/coupons/delete/:id',
  verifyAdminAccessToken,
  checkPermission('Coupon', 'delete'),
  validateParams(couponValidator.couponIdParamSchema),
  adminController.deleteCoupon
);

router.get('/dashboard-stats', verifyAdminAccessToken, isSuperAdmin, adminController.getAdminDashboardStats);


router.patch(
  '/clients/:id/block',
  verifyAdminAccessToken,
  isAdmin,
  validateParams(adminValidator.idParamSchema),
  validate(adminValidator.blockUnblockSchema),
  adminController.toggleBlockClient
);

router.patch(
  '/partners/:id/block',
  verifyAdminAccessToken,
   isAdmin,
  validateParams(adminValidator.idParamSchema),
  validate(adminValidator.blockUnblockSchema),
  adminController.toggleBlockPartner
);

export default router;