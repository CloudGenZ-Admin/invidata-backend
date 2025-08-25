import express from 'express';
import { login, logout, getProductVersion } from '../controllers/auth.controller.js';

const router = express.Router();


router.post('/login', login);
router.post('/logout', logout);
router.get('/product-version', getProductVersion);


router.post('/user/credits', getUserCreditInfo);
router.post('/user/credits/deduct', deductUserCredits);

export default router;
