import express from 'express';
import { verifyToken } from '../../middlewares/auth.middleware.js';
import { purchaseSubscription, addCredits, addUsers  , handleCashfreeWebhook} from '../../controllers/client-dash/subscription.controller.js';

import { validateCoupon } from '../../controllers/client-dash/dashboard.controller.js';
const router = express.Router();

router.post('/subscribe', verifyToken, purchaseSubscription);
router.post('/credits', verifyToken, addCredits);
router.post('/users', verifyToken, addUsers);


router.post('/validate-coupon',  verifyToken, validateCoupon);


router.post('/subscription', handleCashfreeWebhook);


export default router;