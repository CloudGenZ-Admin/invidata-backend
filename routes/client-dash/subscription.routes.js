import express from 'express';
import { createSubscription, getMySubscriptions, cancelSubscription } from '../../controllers/client-dash/subscription.controller.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { createSubscriptionSchema, cancelSubscriptionSchema } from '../../validators/subscription.validator.js';
import { verifyToken } from '../../middlewares/auth.middleware.js';

const router = express.Router();

router.post('/create', verifyToken, validate(createSubscriptionSchema), createSubscription);
router.get('/my-subscriptions', verifyToken, getMySubscriptions);
router.post('/cancel/:usersubscriptionID', verifyToken, validate(cancelSubscriptionSchema), cancelSubscription);

export default router;
