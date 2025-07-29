import express from 'express';
import {
  createSubscription,
  getMySubscriptions,
  cancelSubscription
} from '../../controllers/client-dash/subscription.controller.js';

import { verifyToken } from '../../middlewares/auth.middleware.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import {
  createSubscriptionSchema,
  cancelSubscriptionSchema
} from '../../validators/subscription.validator.js';

const router = express.Router();

router.post('/', verifyToken, validateBody(createSubscriptionSchema), createSubscription);
router.get('/my-subscriptions', verifyToken, getMySubscriptions);
router.patch('/:id/cancel', verifyToken, validateParams(cancelSubscriptionSchema), cancelSubscription);

export default router;
