import express from 'express';
import { verifyToken } from '../../middlewares/auth.middleware.js';
import { downloadSoftware } from '../../controllers/client-dash/download.controller.js';

const router = express.Router();

// Protected download route - requires auth + active subscription
router.get('/software', verifyToken, downloadSoftware);

export default router;
