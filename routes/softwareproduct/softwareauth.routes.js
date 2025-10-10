import express from 'express';
import { login, logout, getProductVersion ,getUserCreditInfo ,deductUserCredits ,  validateUserEmail  } from '../../controllers/softwareproduct/softwareproductcontroller.js';

const router = express.Router();


router.post('/login', login);
router.post('/logout', logout);
router.get('/product-version', getProductVersion);


router.post('/user/credits', getUserCreditInfo);
router.post('/user/credits/deduct', deductUserCredits);
router.post('/validate-useremail', validateUserEmail);


export default router;
