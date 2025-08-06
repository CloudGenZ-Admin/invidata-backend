import express from 'express';
import * as partnerAuth from '../../controllers/partner-dash/subdash.controller.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { protectPartner } from '../../middlewares/auth.middleware.js';
import * as partnerValidator from '../../validators/partnerdash.validator.js';

const router = express.Router();

//  Done
router.post(
    '/sub-distributors',
    protectPartner,
    validate(partnerValidator.createSubDistributorSchema),
    partnerAuth.createSubDistributor
);
  

// Get a list of all sub-distributors for the logged-in partner
router.get(
    '/sub-distributors',
    protectPartner,
    partnerAuth.listSubDistributors
);


// Update a specific sub-distributor
router.put(
    '/sub-distributors/:subDistributorId',
    protectPartner,
    validate(partnerValidator.updateSubDistributorSchema),
    partnerAuth.updateSubDistributor
);

// Deactivate (soft delete) a specific sub-distributor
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

// Get the sales dashboard for the logged-in partner

router.get('/partner/sales',protectPartner, partnerAuth.getDashboardData);


export default router;