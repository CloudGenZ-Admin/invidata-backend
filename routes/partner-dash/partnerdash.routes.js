import express from 'express';
import * as partnerAuth from '../../controllers/partner-dash/subdash.controller.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { protectPartner } from '../../middlewares/auth.middleware.js';
import * as partnerValidator from '../../validators/partnerdash.validator.js';

const router = express.Router();


router.post(
    '/sub-distributors',
    protectPartner,
    validate(partnerValidator.inviteSubDistributorSchema),
    partnerAuth.inviteSubDistributor
);

router.post(
  "/register-with-referral",
  validate(partnerValidator.registerSubDistributorSchema),
  partnerAuth.registerSubDistributor
);


// router.get(
//     '/sub-distributors',
//     protectPartner,
//     partnerAuth.listSubDistributors
// );


// router.put(
//     '/sub-distributors/:subDistributorId',
//     protectPartner,
//     validate(partnerValidator.registerSubDistributorSchema),
//     partnerAuth.updateSubDistributor
// );


router.delete(
    '/sub-distributors/:subDistributorId',
    protectPartner,
    partnerAuth.deleteSubDistributor
);


router.get(
    '/sub-distributors/sales',
    protectPartner,
    partnerAuth.listSubDistributorsWithSales
);


router.get(
    '/partner/sales',
    protectPartner,
    partnerAuth.getDashboardData
);

export default router;