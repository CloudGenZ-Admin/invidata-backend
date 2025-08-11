import express from 'express';
import * as clientMgmtController from '../../controllers/admin/client.managment.js';
import { verifyAdminAccessToken, canManageClients } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import * as clientValidator from '../../validators/admin.clientManagement.validator.js';

const router = express.Router();


router.get(
  '/clients/dashboard-stats',
  verifyAdminAccessToken,
  canManageClients,
  clientMgmtController.getClientDashboardStats
);


router.post(
  '/clients/assign',
  verifyAdminAccessToken,
  canManageClients,
  validate(clientValidator.assignClientSchema),
  clientMgmtController.assignClientToPartner
);


router.get(
  '/clients/getAllClients',
  verifyAdminAccessToken,
  canManageClients,
  clientMgmtController.getAllClients
);


router.post(
  '/clients/createClients',
  verifyAdminAccessToken,
  canManageClients,
  validate(clientValidator.createClientSchema),
  clientMgmtController.createClientByAdmin
);


router.get(
  '/clients/getByid/:id',
  verifyAdminAccessToken,
  canManageClients,
  clientMgmtController.getClientById
);


router.put(
  '/clients/update/:id',
  verifyAdminAccessToken,
  canManageClients,
  validate(clientValidator.updateClientSchema),
  clientMgmtController.updateClientByAdmin
);


router.delete(
  '/clients/delete/:id',
  verifyAdminAccessToken,
  canManageClients,
  clientMgmtController.deleteClientByAdmin
);


router.post(
  '/clients/:clientId/unassign',
  verifyAdminAccessToken,
  canManageClients,
  clientMgmtController.unassignClientFromPartner
);

export default router;
