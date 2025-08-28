import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { v4 as uuidv4 } from 'uuid';
import {
  createSubscription,
  createPaymentLink,
  verifyWebhookSignature,
  cancelSubscription
} from '../../services/cashfree.service.js';
import { Op } from 'sequelize';
import { calculateCommission } from '../partner-dash/commission.controller.js';

const User = db.User;
const DiscountCoupon = db.DiscountCoupon;
const SystemConfig = db.SystemConfig;
const PaymentTransaction = db.PaymentTransaction;

const getDiscountDetails = async (basePrice, discountCode) => {
  if (!discountCode) return { finalPrice: basePrice, discountApplied: false, message: 'No coupon provided.' };

  const coupon = await DiscountCoupon.findOne({
    where: {
      couponCode: discountCode.toUpperCase().trim(),
      isActive: true,
      expiryDate: { [Op.gt]: new Date() },
      applicableTo: { [Op.in]: ['Client', 'Both'] }
    },
  });

  if (!coupon) return { finalPrice: basePrice, discountApplied: false, message: 'Invalid or expired coupon.' };

  let finalPrice = basePrice;
  if (coupon.discountType === 'Percentage') finalPrice -= (basePrice * parseFloat(coupon.discountValue)) / 100;
  else if (coupon.discountType === 'Flat') finalPrice -= parseFloat(coupon.discountValue);

  return {
    finalPrice: Math.max(0, finalPrice),
    discountApplied: true,
    message: `Coupon '${discountCode}' applied successfully.`,
    type: coupon.discountType,
    value: coupon.discountValue,
  };
};

const calculatePrice = async (userCount, discountCode) => {
  const cfg = await SystemConfig.findOne();
  if (!cfg) throw new Error("System configuration not found");

  const basePrice = userCount === 1 ? cfg.clientAnnualFee : cfg.clientMonthlyFee * 12 * userCount;
  const discountInfo = await getDiscountDetails(basePrice, discountCode);

  return {
    authPrice: discountInfo.finalPrice,
    renewalPrice: basePrice,
    discountInfo,
  };
};


export const purchaseSubscription = async (req, res) => {
  try {
    const { userCount, discountCode } = req.body;
    const user = req.user;

    if (!user || !userCount || userCount < 1) {
      logger.warn("Invalid purchase subscription request", { userId: user?.userID, userCount });
      return res.status(400).json({ message: 'User count must be positive.' });
    }

    const { authPrice, renewalPrice, discountInfo } = await calculatePrice(userCount, discountCode);

    if (discountCode && !discountInfo.discountApplied) {
      return res.status(400).json({ message: discountInfo.message });
    }

    const subscriptionPayload = {
      subscription_id: `sub_${user.userID}_${Date.now()}`,
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
        customer_name: user.userFullname || user.userName || 'INVI User',
      },
      plan_details: {
        plan_name: userCount === 1 ? "Single User Plan" : "Multi User Plan",
        plan_type: 'PERIODIC',
        plan_amount: renewalPrice,
        plan_max_amount: renewalPrice,
        plan_max_cycles: 0,
        plan_intervals: 1,
        plan_interval_type: 'YEAR',
        plan_currency: 'INR',
        plan_note: "Annual Subscription"
      },
      authorization_details: {
        authorization_amount: authPrice,
        authorization_amount_refund: false,
      },
      subscription_meta: {
        return_url: `${process.env.FRONTEND_URL}/client/dashboard/subscription`,
        notify_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree`,
      },
      subscription_first_charge_time: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString(),
      subscription_tags: { userId: String(user.userID), userCount: String(userCount) },
    };

    const sessionId = await createSubscription(subscriptionPayload);

    if (!sessionId) {
      logger.error("No session ID returned from Cashfree", { userId: user.userID });
      throw new Error("No session ID returned from Cashfree");
    }

    logger.info("Subscription session created", { userId: user.userID, sessionId });
    return res.status(200).json({ subscription_session_id: sessionId, renewalPrice, authPrice, discountInfo });
  } catch (error) {
    logger.error("Error purchasing subscription:", { message: error.message, stack: error.stack });
    return res.status(500).json({ message: "Failed to create subscription session." });
  }
};


export const addCredits = async (req, res) => {
  try {
    const { amount } = req.body;
    const user = req.user;

    if (!amount || typeof amount !== 'number' || amount <= 0) {
      logger.warn("Invalid add credits request", { userId: user?.userID, amount });
      return res.status(400).json({ message: 'Invalid amount.' });
    }

    const currentCredits = user.shareCredit - user.usedCredit;
    if (currentCredits + amount > 10) {
      logger.warn("Credit limit exceeded", { userId: user.userID, currentCredits, attemptedAdd: amount });
      return res.status(400).json({ message: 'Cannot add more than 10 credits.' });
    }

    const orderDetails = {
      order_id: `order_${uuidv4()}`,
      order_amount: amount,
      order_currency: 'INR',
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
      },
      order_meta: {
        return_url: `${process.env.FRONTEND_URL}/client/dashboard/subscription`,
        notify_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree`,
      },
      order_tags: { userID: String(user.userID), purchaseType: 'credits', creditsAmount: String(amount) },
    };

    const paymentLink = await createPaymentLink(orderDetails);

    logger.info("Payment link created for credits", { userId: user.userID, amount });
    res.status(200).json({ message: 'Payment link created for credits.', paymentLink });
  } catch (err) {
    logger.error('Add credits error:', { message: err.message, stack: err.stack });
    res.status(500).json({ message: err.message || 'Error adding credits.' });
  }
};

export const addUsers = async (req, res) => {
  try {
    const { count } = req.body;
    const user = req.user;

    if (!count || count < 1) {
      logger.warn("Invalid add users request", { userId: user?.userID, count });
      return res.status(400).json({ message: 'Invalid user count.' });
    }

    if (user.userType !== 'Multiple User') {
      return res.status(403).json({ message: 'Only multi-user plans can add users.' });
    }

    if ((user.maxSubUser + count) > 9) {
      return res.status(400).json({ message: `Cannot add more than 9 sub-users. You can add ${9 - user.maxSubUser} more.` });
    }


    const cfg = await SystemConfig.findOne();
    const today = new Date();
    const subscriptionStart = user.subscriptionExpiryDate ? new Date(user.subscriptionExpiryDate) : today;
    const monthsLeft = Math.max(1, 12 - (today.getMonth() - subscriptionStart.getMonth()));

    const authAmount = count * cfg.clientMonthlyFee * monthsLeft;
    const recurringAmount = (user.maxSubUser + count) * cfg.clientMonthlyFee;

    const orderDetails = {
      order_id: `order_${uuidv4()}`,
      order_amount: authAmount,
      order_currency: 'INR',
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
      },
      order_meta: {
        return_url: `${process.env.FRONTEND_URL}/client/dashboard/subscription`,
        notify_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree`,
      },
      order_tags: { userID: String(user.userID), purchaseType: 'users', usersCount: String(count) },
    };

    const sessionId = await createSubscription({
      ...orderDetails,
      plan_details: {
        plan_name: "Multi User Plan",
        plan_type: 'PERIODIC',
        plan_amount: recurringAmount,
        plan_max_amount: recurringAmount,
        plan_max_cycles: 0,
        plan_intervals: 1,
        plan_interval_type: 'YEAR',
        plan_currency: 'INR'
      },
      authorization_details: { authorization_amount: authAmount, authorization_amount_refund: false },
      subscription_first_charge_time: today.toISOString(),
    });

    logger.info("Add users subscription session created", { userId: user.userID, sessionId, newUsers: count });
    res.status(200).json({ message: 'Subscription created for adding users.', subscription_session_id: sessionId });
  } catch (err) {
    logger.error('Add users error:', { message: err.message, stack: err.stack });
    res.status(500).json({ message: err.message || 'Error adding users.' });
  }
};


export const handleCashfreeWebhook = async (req, res) => {
  try {
    if (!verifyWebhookSignature(req.headers, req.body.toString())) {
      logger.warn("Invalid webhook signature");
      return res.status(400).send("Invalid signature");
    }

    const event = JSON.parse(req.body.toString());
    const { data } = event;

    const purchaseType = data?.subscription?.tags?.purchaseType || data?.order?.tags?.purchaseType;
    const userId = data?.subscription?.tags?.userId || data?.order?.tags?.userID;
    if (!userId) return res.status(400).send("User ID not found in tags.");

    const user = await User.findOne({ where: { userID: userId } });
    if (!user) return res.status(404).send("User not found");

    const externalRef =
      data?.subscription_payment?.payment_id ||
      data?.order?.order_id ||
      data?.subscription?.subscription_id;

    if (externalRef) {
      const existingTx = await PaymentTransaction.findOne({ where: { externalReference: externalRef } });
      if (existingTx) {
        logger.info("Duplicate webhook ignored", { externalRef });
        return res.status(200).send("Already processed");
      }
    }

    switch (event.type) {
      case "SUBSCRIPTION_PAYMENT_SUCCESS":
        if (purchaseType === "users") {
          const newUsersCount = parseInt(data.subscription.tags.usersCount, 10);
          const oldSubscriptionId = user.cashfreeSubscriptionID;

          user.maxSubUser += newUsersCount;
          user.userType = user.maxSubUser > 1 ? "Multiple User" : "Single User";
          user.cashfreeSubscriptionID = data.subscription.subscription_id;
          await user.save();

          if (oldSubscriptionId && oldSubscriptionId !== user.cashfreeSubscriptionID) {
            try {
              await cancelSubscription(oldSubscriptionId);
            } catch (err) {
              logger.error("Error cancelling old subscription:", { message: err.message });
            }
          }
        } else {
          user.subscriptionStatus = "Active";
          user.cashfreeSubscriptionID = data.subscription.subscription_id;
          user.subscriptionExpiryDate = new Date(new Date().setFullYear(new Date().getFullYear() + 1));
          user.maxSubUser = parseInt(data.subscription.tags.userCount, 10) || 1;
          user.userType = user.maxSubUser > 1 ? "Multiple User" : "Single User";
          await user.save();

          if (user.partnerID) {
            const amount = data.subscription_payment?.payment_amount || data.subscription.plan_amount;
            await calculateCommission(user.userID, amount); 
          }
        }
        break;

      case "ORDER_PAYMENT_SUCCESS":
        if (purchaseType === "credits") {
          const creditsAmount = parseInt(data.order.tags.creditsAmount, 10);
          const currentCredits = user.shareCredit - user.usedCredit;
          const finalCredits = Math.min(currentCredits + creditsAmount, 10);
          user.shareCredit = user.usedCredit + finalCredits;
          await user.save();
        }
        break;
    }

    if (externalRef) {
      await PaymentTransaction.create({
        userID: user.userID,
        subscriptionID: data.subscription?.subscription_id || null,
        amount: data.subscription_payment?.payment_amount || data.order?.order_amount || 0,
        status: "SUCCESS",
        paymentDate: new Date(),
        externalReference: externalRef
      });
    }

    res.status(200).send("Webhook processed");
  } catch (error) {
    logger.error("Webhook error:", { message: error.message, stack: error.stack });
    res.status(500).send("Internal Server Error");
  }
};

export const handleCashfreeReturn = async (req, res) => {
  try {
    logger.info('Cashfree return received', req.body);

    const status = req.body?.cf_status === 'ACTIVE' ? 'success' : 'error';
    return res.redirect(
      `${process.env.FRONTEND_URL}/client/dashboard/subscription?status=${status}`
    );
  } catch (error) {
    logger.error('Return handler error:', error);
    return res.redirect(
      `${process.env.FRONTEND_URL}/client/dashboard/subscription?status=error&message=ServerError`
    );
  }
};

export const verifyPaymentStatus = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const user = req.user;

    if (!sessionId) {
      return res.status(400).json({ message: 'Session ID is required' });
    }

    const userRecord = await User.findOne({
      where: {
        userID: user.userID,
        cashfreeSubscriptionID: { [Op.like]: `%${sessionId.split('_')[1]}%` }
      }
    });

    if (!userRecord) {
      return res.status(404).json({
        message: 'Payment session not found',
        status: 'not_found'
      });
    }

    const paymentStatus = {
      sessionId,
      subscriptionStatus: userRecord.subscriptionStatus,
      subscriptionExpiryDate: userRecord.subscriptionExpiryDate,
      userType: userRecord.userType,
      maxSubUser: userRecord.maxSubUser,
      isActive: userRecord.subscriptionStatus === 'Active',
      cashfreeId: userRecord.cashfreeSubscriptionID
    };

    return res.status(200).json({
      message: 'Payment status retrieved successfully',
      data: paymentStatus
    });
  } catch (error) {
    logger.error('Error verifying payment status:', { error: error.message, stack: error.stack });
    return res.status(500).json({ message: 'Failed to verify payment status' });
  }
};