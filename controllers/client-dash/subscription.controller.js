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
        return_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree/return`,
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

    await user.update({
      cashfreeSubscriptionID: sessionId
    });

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
      return res.status(400).json({ message: "Invalid user count." });
    }

    if ((user.maxSubUser + count) > 9) {
      return res.status(400).json({
        message: `Cannot add more than 9 sub-users. You can add ${9 - user.maxSubUser} more.`
      });
    }


    if (user.userType === "Single User") {
      user.userType = "Multiple User";
      user.planName = "Multiple UserPlan";
      await user.save();
    }

    const cfg = await SystemConfig.findOne();
    const currentMonth = today.getMonth(); 
    let monthsLeft = 12 - (currentMonth + 1);
    if (monthsLeft <= 0) monthsLeft = 12;

    const authAmount = count * cfg.clientMonthlyFee * monthsLeft;
    const recurringAmount = (user.maxSubUser + count) * cfg.clientMonthlyFee;

    const orderDetails = {
      order_id: `order_${uuidv4()}`,
      order_amount: authAmount,
      order_currency: "INR",
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
      },
      order_meta: {
        return_url: `${process.env.FRONTEND_URL}/client/dashboard/subscription`,
        notify_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree`,
      },
      order_tags: { userID: String(user.userID), purchaseType: "users", usersCount: String(count) },
    };

    const sessionId = await createSubscription({
      ...orderDetails,
      plan_details: {
        plan_name: "Multi User Plan",
        plan_type: "PERIODIC",
        plan_amount: recurringAmount,
        plan_max_amount: recurringAmount,
        plan_max_cycles: 0,
        plan_intervals: 1,
        plan_interval_type: "YEAR",
        plan_currency: "INR"
      },
      authorization_details: { authorization_amount: authAmount, authorization_amount_refund: false },
      subscription_first_charge_time: today.toISOString(),
    });

    logger.info("Add users subscription session created", { userId: user.userID, sessionId, newUsers: count });
    res.status(200).json({ message: "Subscription created for adding users.", subscription_session_id: sessionId });
  } catch (err) {
    logger.error("Add users error:", { message: err.message, stack: err.stack });
    res.status(500).json({ message: err.message || "Error adding users." });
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

    const purchaseType =
      data?.subscription?.tags?.purchaseType || data?.order?.tags?.purchaseType;
    const userId =
      data?.subscription?.tags?.userID || data?.order?.tags?.userID;

    if (!userId) return res.status(400).send("User ID not found in tags.");

    const user = await User.findOne({ where: { userID: userId } });
    if (!user) return res.status(404).send("User not found");

    switch (event.type) {
      case "SUBSCRIPTION_PAYMENT_SUCCESS":
        if (purchaseType === "users") {
          const newUsersCount = parseInt(data.subscription.tags.usersCount, 10);
          const oldSubscriptionId = user.cashfreeSubscriptionID;


          user.maxSubUser = Math.min(9, user.maxSubUser + newUsersCount);


          if (user.maxSubUser > 1) {
            user.userType = "Multiple User";
            user.planName = "Multiple UserPlan";
          }


          user.cashfreeSubscriptionID = data.subscription.subscription_id;


          if (
            !user.subscriptionExpiryDate ||
            new Date(user.subscriptionExpiryDate) < new Date()
          ) {
            user.subscriptionExpiryDate = new Date(
              new Date().setFullYear(new Date().getFullYear() + 1)
            );
          }

          await user.save();


          if (oldSubscriptionId && oldSubscriptionId !== user.cashfreeSubscriptionID) {
            try {
              await cancelSubscription(oldSubscriptionId);
            } catch (err) {
              logger.error("Error cancelling old subscription:", {
                message: err.message,
              });
            }
          }

          logger.info("Add users webhook processed", {
            userId: user.userID,
            newUsersCount,
          });
        } else {

          user.subscriptionStatus = "Active";
          user.cashfreeSubscriptionID = data.subscription.subscription_id;
          user.subscriptionExpiryDate = new Date(
            new Date().setFullYear(new Date().getFullYear() + 1)
          );
          user.maxSubUser = parseInt(data.subscription.tags.userCount, 10) || 1;
          user.userType = user.maxSubUser > 1 ? "Multiple User" : "Single User";
          user.planName =
            user.maxSubUser > 1 ? "Multiple UserPlan" : "Single UserPlan";

          await user.save();


          if (user.partnerID) {
            const amount =
              data.subscription_payment?.payment_amount ||
              data.subscription.plan_amount;
            await calculateCommission(user.userID, amount);
          }

          logger.info("Initial subscription webhook processed", {
            userId: user.userID,
          });
        }
        break;

      case "ORDER_PAYMENT_SUCCESS":
        if (purchaseType === "credits") {
          const creditsAmount = parseInt(data.order.tags.creditsAmount, 10);
          const currentCredits = user.shareCredit - user.usedCredit;
          const finalCredits = Math.min(currentCredits + creditsAmount, 10);
          user.shareCredit = Math.min(user.shareCredit + creditsAmount, user.usedCredit + 10);
          await user.save();
          logger.info("Credits webhook processed", {
            userId: user.userID,
            creditsAmount: finalCredits,
          });
        }
        break;
    }

    res.status(200).send("Webhook processed");
  } catch (error) {
    logger.error("Webhook error:", { message: error.message, stack: error.stack });
    res.status(500).send("Internal Server Error");
  }
};


export const handleCashfreeReturn = async (req, res) => {
  try {
    logger.info('Received data on Cashfree return URL:', req.body);


    if (!req.body) {
      logger.warn('No request body received in return URL');
      return res.redirect(`${process.env.FRONTEND_URL}/client/dashboard/subscription?status=error&message=NoData`);
    }

    const { cf_status, cf_subscriptionId } = req.body;


    if (cf_status === 'ACTIVE') {

      const subscriptionIdParts = cf_subscriptionId.split('_');
      let userId;

      if (subscriptionIdParts.length >= 2 && subscriptionIdParts[0] === 'sub') {
        userId = parseInt(subscriptionIdParts[1]);
      } else {
        logger.error('Invalid subscription ID format:', cf_subscriptionId);
        return res.redirect(`${process.env.FRONTEND_URL}/client/dashboard/subscription?status=error&message=InvalidData`);
      }

      const user = await User.findByPk(userId);

      if (!user) {
        logger.error(`User not found for subscription ID: ${cf_subscriptionId}`);
        return res.redirect(`${process.env.FRONTEND_URL}/client/dashboard/subscription?status=error&message=UserNotFound`);
      }

      logger.info(`Activating subscription for user: ${user.userID}`);
      logger.info(`User partnerID: ${user.partnerID}`);


      user.subscriptionStatus = 'Active';
      user.cfSubscriptionId = req.body.cf_subReferenceId;
      user.subscriptionExpiryDate = new Date(new Date().setFullYear(new Date().getFullYear() + 1));
      user.userSubscribedManager = true;
      user.userType = user.maxSubUser > 1 ? 'Multiple User' : 'Single User';

      await user.save();
      logger.info(`Successfully activated subscription for user ID: ${user.userID}`);

      await PaymentTransaction.create({
        userID: user.userID,
        subscriptionID: cf_subscriptionId,
        amount: parseFloat(req.body.cf_authAmount),
        status: 'SUCCESS',
        paymentDate: new Date()
      });

      logger.info(`Payment recorded for user ID: ${user.userID}, amount: ${req.body.cf_authAmount}`);

      // Create commission for partner if client has one
      if (!user.partnerID) {
        logger.warn(`No partnerID found for user ${user.userID} - skipping commission creation`);
      } else {
        try {
          const paymentAmount = parseFloat(req.body.cf_authAmount);

          // Validate payment amount
          if (isNaN(paymentAmount) || paymentAmount <= 0) {
            logger.error(`Invalid payment amount received: ${req.body.cf_authAmount}`);
            throw new Error(`Invalid payment amount: ${req.body.cf_authAmount}`);
          }

          const commissionResult = await calculateCommission(user.userID, paymentAmount);

          if (commissionResult.commissions && commissionResult.commissions.length > 0) {
            logger.info(`Created ${commissionResult.commissions.length} commission(s) for client ${user.userID}`);
          } else {
            logger.warn(`No commissions created for client ${user.userID}: ${commissionResult.message}`);
          }
        } catch (commissionError) {
          logger.error('Error creating commission:', {
            clientId: user.userID,
            error: commissionError.message

          });
        }
      }
    }


    res.redirect(`${process.env.FRONTEND_URL}/client/dashboard/subscription?status=success`);
  } catch (error) {
    logger.error('Error in handleCashfreeReturn:', error);
    res.redirect(`${process.env.FRONTEND_URL}/client/dashboard/subscription?status=error&message=ServerError`);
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


