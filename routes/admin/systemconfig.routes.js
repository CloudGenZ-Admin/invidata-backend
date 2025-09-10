import express from "express";
const router = express.Router();

import { getSystemConfigs, createOrUpdateSystemConfig } from "../../controllers/admin/systemconfig.controller.js.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { createOrUpdateSystemConfigSchema } from "../../validators/systemConfig.validator.js";
import { verifyAdminAccessToken, isSuperAdmin, checkPermission } from "../../middlewares/auth.middleware.js";




router.get(
  "/system/configurations",
  getSystemConfigs
);

router.post(
  "/system/configurations",
  verifyAdminAccessToken,
  isSuperAdmin,
  checkPermission('SystemConfiguration', 'create'),
  validate(createOrUpdateSystemConfigSchema),
  createOrUpdateSystemConfig
);

export default router;