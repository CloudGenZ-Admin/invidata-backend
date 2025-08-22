import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { createSubscription, verifyWebhookSignature } from '../../services/cashfree.service.js';
import { Plans } from '../../constant/plans.js';
import { Op } from 'sequelize';

const User = db.User;
const DiscountCoupon = db.DiscountCoupon;


const getDiscountDetails = async (basePrice, discountCode) => {
  if (!discountCode) {
    return { finalPrice: basePrice, discountApplied: false, message: 'No coupon provided.' };
  }

  const coupon = await DiscountCoupon.findOne({
    where: {
      couponCode: discountCode.toUpperCase().trim(),
      isActive: true,
      expiryDate: { [Op.gt]: new Date() },
      applicableTo: { [Op.in]: ['Client', 'Both'] }
    },
  });

  if (!coupon) {
    return { finalPrice: basePrice, discountApplied: false, message: 'Invalid or expired coupon code.' };
  }

  let finalPrice = basePrice;
  if (coupon.discountType === 'Percentage') {
    finalPrice = basePrice - (basePrice * parseFloat(coupon.discountValue)) / 100;
  } else if (coupon.discountType === 'Flat') {
    finalPrice = basePrice - parseFloat(coupon.discountValue);
  }

  return {
    finalPrice: Math.max(0, finalPrice),
    discountApplied: true,
    message: `Coupon '${discountCode}' applied successfully.`,
    type: coupon.discountType,
    value: coupon.discountValue,
  };
};

const calculatePrice = async (userCount, discountCode) => {
  const renewalPrice = userCount === 1 ? 12000 : 900 * 12 * userCount;
  const discountInfo = await getDiscountDetails(renewalPrice, discountCode);
  return { authPrice: discountInfo.finalPrice, renewalPrice, discountInfo };
};



export const purchaseSubscription = async (req, res) => {
  try {
    const { userCount, discountCode } = req.body;
    const user = req.user;

    if (!user || !userCount || userCount < 1) {
      return res.status(400).json({ message: 'User count must be a positive number.' });
    }

    const { authPrice, renewalPrice, discountInfo } = await calculatePrice(userCount, discountCode);

    if (discountCode && !discountInfo.discountApplied) {
      return res.status(400).json({ message: discountInfo.message });
    }

    const selectedPlan = userCount === 1 ? Plans.singleUser : Plans.multiUser;

    const subscriptionPayload = {
      subscription_id: `sub_${user.userID}_${Date.now()}`,
      plan_id: selectedPlan.id,
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
        customer_name: user.userFullname || user.userName || 'INVI User',
      },
      auth_amount: authPrice,
      subscription_note: `${selectedPlan.name} - Annual Subscription`,
      tags: {
        userId: String(user.userID),
        userCount: String(userCount),
      },
      return_url: `${process.env.FRONTEND_URL}/payment-status`,
    };

    const sessionId = await createSubscription(subscriptionPayload);
    if (!sessionId) {
      throw new Error('Cashfree did not return a session id.');
    }
    
 
    
    return res.status(200).json({
      subscription_session_id: sessionId,
      renewalPrice,
      authPrice,
      discountInfo,
    });
  } catch (error) {
    logger.error('Error purchasing subscription:', { error: error.message, stack: error.stack });
    return res.status(500).json({ message: 'Failed to create subscription session.' });
  }
};


export const handleCashfreeWebhook = async (req, res) => {
  try {
    if (!verifyWebhookSignature(req.headers, req.body.toString())) {
      logger.warn('Invalid Cashfree webhook signature received.');
      return res.status(400).send('Invalid signature');
    }

    const event = JSON.parse(req.body.toString());
    const data = event?.data || {};
    const subscription = data.subscription || {};
    const payment = data.subscription_payment || {};

    logger.info('Cashfree webhook received and verified', { type: event.type, subId: subscription.subscription_id });

    const userId = subscription?.tags?.userId;
    if (!userId) {
      logger.error('Webhook processing failed: No userId found in webhook tags.');
      return res.status(400).send('Missing userId in tags');
    }

    const user = await User.findOne({ where: { userID: userId } });
    if (!user) {
      logger.error(`Webhook processing failed: User not found for userID ${userId}.`);
      return res.status(404).send('User not found');
    }
    
    
    if (event.type === 'SUBSCRIPTION_PAYMENT_SUCCESS' || (event.type === 'SUBSCRIPTION_STATUS_CHANGE' && subscription.subscription_status === 'ACTIVE')) {
      logger.info(`Activating subscription for user: ${user.userID}`);

      user.subscriptionStatus = 'Active';
      user.userSubscribedManager = 'Yes';
      user.cashfreeSubscriptionID = subscription.subscription_id;

      if (subscription.subscription_expiry_time) {
        user.subscriptionExpiryDate = new Date(subscription.subscription_expiry_time);
      }
      
      const userCountFromTags = parseInt(subscription.tags.userCount, 10);
      if (!isNaN(userCountFromTags)) {
        user.maxSubUser = userCountFromTags;
        user.userType = userCountFromTags > 1 ? 'Multiple User' : 'Single User';
        user.planName = userCountFromTags > 1 ? 'Multiple UserPlan' : 'Single UserPlan';
      }

    } else if (event.type === 'SUBSCRIPTION_PAYMENT_FAILED') {
      logger.warn(`Subscription payment failed for user: ${user.userID}`, {
        failure_reason: payment.failure_reason,
      });
      user.subscriptionStatus = 'Failed';

    } else if (event.type === 'SUBSCRIPTION_STATUS_CHANGE' && (subscription.subscription_status === 'CANCELLED' || subscription.subscription_status === 'TERMINATED')) {
      logger.info(`Subscription cancelled for user: ${user.userID}`);
      user.subscriptionStatus = 'Cancelled';
    }
    
    await user.save();
    logger.info(`User ${user.userID} record updated with status: ${user.subscriptionStatus}`);
    
    return res.status(200).send('Webhook processed');
  } catch (error) {
    logger.error('Error handling Cashfree webhook:', { error: error.message, stack: error.stack });
    return res.status(500).send('Internal Server Error');
  }
};



export const addCredits = async (req, res) => {
  try {
    const { amount, totalCost } = req.body;
    const user = req.user;

    if (!amount || typeof amount !== 'number' || amount <= 0 || !totalCost) {
      return res.status(400).json({ message: 'Invalid amount or total cost.' });
    }

    const orderDetails = {
      order_id: `order_${uuidv4()}`,
      order_amount: totalCost,
      order_currency: 'INR',
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
      },
      order_meta: {
        return_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree/return`,
        notify_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree`,
      },
      order_tags: {
        userID: String(user.userID),
        purchaseType: 'credits',
        creditsAmount: String(amount),
      },
    };

    const sessionId = await createOrder(orderDetails);
    if (!sessionId) throw new Error('No sessionId from Cashfree order.');

    res.status(200).json({
      message: 'Order for credits created successfully.',
      sessionId,
    });
  } catch (err) {
    logger.error('Add credits error:', { message: err.message, stack: err.stack });
    res.status(500).json({ message: err.message || 'Error adding credits.' });
  }
};


export const addUsers = async (req, res) => {
  try {
    const { count, totalCost } = req.body;
    const user = req.user;

    if (!count || typeof count !== 'number' || count <= 0 || !totalCost) {
      return res.status(400).json({ message: 'Invalid user count or total cost.' });
    }

    if (user.userType !== 'Multiple User') {
      return res.status(403).json({ message: 'Only multi-user plans can add users.' });
    }

    const orderDetails = {
      order_id: `order_${uuidv4()}`,
      order_amount: totalCost,
      order_currency: 'INR',
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
      },
      order_meta: {
        return_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree/return`,
        notify_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree`,
      },
      order_tags: {
        userID: String(user.userID),
        purchaseType: 'users',
        usersCount: String(count),
      },
    };

    const sessionId = await createOrder(orderDetails);
    if (!sessionId) throw new Error('No sessionId from Cashfree order.');

    res.status(200).json({
      message: 'Order for adding users created successfully.',
      sessionId,
    });
  } catch (err) {
    logger.error('Add users error:', { message: err.message, stack: err.stack });
    res.status(500).json({ message: err.message || 'Error adding users.' });
  }
};




export const handleCashfreeReturn = async (req, res) => {
  try {
   
    logger.info('Cashfree return received', { body: req.body });
    return res.status(200).json({ message: 'Return URL received', data: req.body });
  } catch (error) {
    logger.error('Error handling Cashfree return:', { error: error.message });
    return res.status(500).json({ message: 'Error' });
  }
};
