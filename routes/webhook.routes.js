import express from 'express';
import cors from 'cors';
import { handleCashfreeWebhook,handleCashfreeReturn , handleCreditReturn ,enableAutoRenewal,disableAutoRenewal } from '../controllers/client-dash/subscription.controller.js';
import { verifyToken } from '../middlewares/auth.middleware.js';

const router = express.Router();


router.use("/cashfree/webhook", express.raw({ type: "application/json" }));
router.use("/cashfree/credits", express.json());
router.use("/cashfree/return", express.urlencoded({ extended: true }));


router.post("/cashfree/webhook", handleCashfreeWebhook);

router.post("/cashfree/return", handleCashfreeReturn);

router.post("/cashfree/credits/return", handleCreditReturn);
router.post("/enable-auto-renewal", verifyToken, enableAutoRenewal);
router.post("/disable-auto-renewal", verifyToken, disableAutoRenewal);

export default router;