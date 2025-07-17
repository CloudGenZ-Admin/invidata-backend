import express from 'express';
import { getAllPlans } from '../controllers/plan.controller.js';
import { ensureAuthenticated } from '../middleware/ensureAuthenticated.js';

const router = express.Router();

router.get('/', ensureAuthenticated, getAllPlans);

export default router;
