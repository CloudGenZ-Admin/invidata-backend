import express from "express";
const router = express.Router();

import { getSystemConfigs, createOrUpdateSystemConfig } from "../../controllers/admin/systemconfig.controller.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { createOrUpdateSystemConfigSchema } from "../../validators/systemConfig.validator.js";
import { verifyAdminAccessToken, isSuperAdmin, checkPermission } from "../../middlewares/auth.middleware.js";




router.get(
  "/system/configurations",
  verifyAdminAccessToken,
  isSuperAdmin, 
  getSystemConfigs
);

router.post(
  "/system/configurations",
  verifyAdminAccessToken,
   isSuperAdmin,
  validate(createOrUpdateSystemConfigSchema),
  createOrUpdateSystemConfig
);

export default router;
