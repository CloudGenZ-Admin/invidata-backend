import express from 'express';
import * as clientMgmtController from '../../controllers/admin/client.managment.js';
import { verifyAdminAccessToken, isSuperAdmin ,checkPermission  ,  isAdmin} from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import * as clientValidator from '../../validators/admin.clientManagement.validator.js';

const router = express.Router();


router.get(
  '/clients/dashboard-stats',
  verifyAdminAccessToken,
   isSuperAdmin,
  clientMgmtController.getClientDashboardStats
);

// Get active users with time period filters
router.get(
  '/clients/active-users',
  verifyAdminAccessToken,
  isAdmin,
  validate(clientValidator.getActiveUsersSchema, 'query'),
  clientMgmtController.getActiveUsers
);

router.post(
  '/clients/assign',
  verifyAdminAccessToken,
    isSuperAdmin,
  validate(clientValidator.assignClientSchema),
  clientMgmtController.assignClientToPartner
);


router.get(
  '/clients/getAllClients',
  verifyAdminAccessToken,
    isAdmin,
  clientMgmtController.getAllClients
);


router.post(
  '/clients/createClients',
  verifyAdminAccessToken,
  checkPermission('Client', 'create'),
  validate(clientValidator.createClientSchema),
  clientMgmtController.createClientByAdmin
);


router.get(
  '/clients/getByid/:id',
  verifyAdminAccessToken,
   isAdmin,
  clientMgmtController.getClientById
);


router.put(
  '/clients/update/:id',
  verifyAdminAccessToken,
  checkPermission('Client', 'update'),
  validate(clientValidator.updateClientSchema),
  clientMgmtController.updateClientByAdmin
);


router.delete(
  '/clients/delete/:id',
  verifyAdminAccessToken,
  checkPermission('Client', 'delete'),
  clientMgmtController.deleteClientByAdmin
);


router.post(
  '/clients/:clientId/unassign',
  verifyAdminAccessToken,
 isSuperAdmin,
  clientMgmtController.unassignClientFromPartner
);

export default router;
