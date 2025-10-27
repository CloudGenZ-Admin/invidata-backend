import express from 'express';
import * as adminController from '../../controllers/admin/adminpayout.controller.js';
import { verifyAdminAccessToken, isAdmin, isSuperAdmin  } from '../../middlewares/auth.middleware.js';
const router = express.Router();


router.get('/payouts', verifyAdminAccessToken, isSuperAdmin , adminController.getMonthlyPayoutRequests);


router.get('/payouts/:payoutID/details', verifyAdminAccessToken, isAdmin , adminController.getPartnerCommissionDetails);


router.post('/payouts/:payoutID/review', verifyAdminAccessToken, isSuperAdmin, adminController.reviewPayoutRequest);


router.post('/payouts/:payoutID/process',  verifyAdminAccessToken, isSuperAdmin, adminController.processPayoutPayment);

router.get('/payouts/:partnerID/commissions', verifyAdminAccessToken, isSuperAdmin, adminController.getAdminPartnerCommissions);

router.patch('/payouts/:commissionID/review',  verifyAdminAccessToken, isSuperAdmin, adminController.reviewIndividualCommission);

// Create manual commission
router.post('/commissions/manual', verifyAdminAccessToken, isSuperAdmin, adminController.createManualCommission);

export default router;