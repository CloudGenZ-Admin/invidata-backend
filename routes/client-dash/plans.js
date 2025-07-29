import express from 'express';
import { getAllPlans } from '../../controllers/client-dash/plan.controller';

const router = express.Router();

router.get('/getPlans', getAllPlans);

export default router;
