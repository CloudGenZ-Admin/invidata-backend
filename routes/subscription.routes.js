import express from 'express';
import {
  activateFreeTrial,
  createSubscription,
  getMySubscriptions,
  cancelSubscription
} from '../controllers/subscription.controller.js';
import { ensureAuthenticated } from '../middlewares/ensureAuthenticated.js';

const router = express.Router();

router.post('/activate-trial', ensureAuthenticated, activateFreeTrial);
router.post('/create', ensureAuthenticated, createSubscription);
router.get('/my', ensureAuthenticated, getMySubscriptions);
router.post('/:id/cancel', ensureAuthenticated, cancelSubscription);

export default router;
