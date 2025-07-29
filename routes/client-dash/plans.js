import express from 'express';
import { getAllPlans } from '../../controllers/client-dash/plan.controller.js';

const router = express.Router();

router.get('/getPlans', getAllPlans);

export default router;
