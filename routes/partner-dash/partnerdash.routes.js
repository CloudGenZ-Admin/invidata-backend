import express from 'express';
import * as partnerAuth from '../../controllers/partner-dash/subdash.controller.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { protectPartner } from '../../middlewares/auth.middleware.js';
import * as partnerValidator from '../../validators/partner.validator.js';

const router = express.Router();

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

// Get aggregated sales data from all direct sub-distributors
router.get(
    '/sub-distributors/sales',
    protectPartner,
    partnerAuth.getSubDistributorSales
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

export default router;