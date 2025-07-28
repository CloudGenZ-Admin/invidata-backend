import express from 'express';
import { getAllPlans } from '../../controllers/client-dash/plan.controller.js';
import { ensureAuthenticated } from '../../middlewares/ensureAuthenticated.js';

const router = express.Router();

router.get('/', ensureAuthenticated, getAllPlans);




export default router;
