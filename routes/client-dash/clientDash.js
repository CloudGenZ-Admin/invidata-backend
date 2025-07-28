import express from 'express';
import { getUserProfile } from '../../controllers/client-dash/plan.controller.js';
import {
    verifyToken
} from '../../middlewares/auth.middleware.js'
const router = express.Router();


router.get('/profile', verifyToken, getUserProfile);


export default router;
