import express from 'express';
import cors from 'cors';
import { handleCashfreeWebhook, handleCashfreeReturn } from '../controllers/client-dash/subscription.controller.js';

const router = express.Router();


router.use('/cashfree', express.raw({ type: 'application/json' }));


router.use(cors());


router.post('/cashfree', handleCashfreeWebhook);


router.post('/cashfree/return', express.json(), handleCashfreeReturn);

export default router;
