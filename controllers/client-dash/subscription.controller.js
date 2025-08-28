import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { v4 as uuidv4 } from 'uuid';
import { createSubscription, createOrder, verifyWebhookSignature } from '../../services/cashfree.service.js';
import { calculateCommission } from '../partner-dash/commission.controller.js';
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
    if (!req.body) {
      return res.status(400).json({ message: 'No request body received' });
    }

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
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
        customer_name: user.userFullname || user.userName || 'INVI User',
      },
      plan_details: {
        plan_name: selectedPlan.name,
        plan_type: 'PERIODIC',
        plan_amount: renewalPrice,
        plan_max_amount: renewalPrice,
        plan_max_cycles: 0,
        plan_intervals: 1,
        plan_interval_type: 'YEAR',
        plan_currency: 'INR',
        plan_note: `${selectedPlan.name} - Annual Subscription`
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
      subscription_tags: {
        userId: String(user.userID),
        userCount: String(userCount),
      },
      subscription_expiry_time: new Date(new Date().setFullYear(new Date().getFullYear() + 10)).toISOString()
    };

    const sessionId = await createSubscription(subscriptionPayload);
    if (!sessionId) {
      throw new Error('Cashfree did not return a session id.');
    }
    
    // Save subscription ID and user count to database before payment redirect
    user.cashfreeSubscriptionID = subscriptionPayload.subscription_id;
    user.maxSubUser = userCount;
    await user.save();
    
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
    if (!req.body) {
      logger.warn('No request body received in webhook');
      return res.status(400).send('No request body received');
    }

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
      logger.info(`User partnerID: ${user.partnerID}`);

      user.subscriptionStatus = 'Active';
      user.userSubscribedManager = 'Yes';
      user.cashfreeSubscriptionID = subscription.subscription_id;

    
      user.subscriptionExpiryDate = new Date(new Date().setFullYear(new Date().getFullYear() + 1));
      
      const userCountFromTags = parseInt(subscription.tags.userCount, 10);
      if (!isNaN(userCountFromTags)) {
        user.maxSubUser = userCountFromTags;
        user.userType = userCountFromTags > 1 ? 'Multiple User' : 'Single User';
        user.planName = userCountFromTags > 1 ? 'Multiple UserPlan' : 'Single UserPlan';
      }

      // Create commission for partner if client has one
      logger.info(`Starting commission calculation for user ${user.userID}`);
      logger.info(`User partnerID: ${user.partnerID}`);
      
      if (!user.partnerID) {
        logger.warn(`No partnerID found for user ${user.userID} - skipping commission creation`);
      } else {
        try {
          const paymentAmount = payment.payment_amount || subscription.plan_amount;
          logger.info(`Payment amount for commission: ${paymentAmount}`);
          
          const commissionResult = await calculateCommission(user.userID, paymentAmount);
          logger.info(`Commission calculation result:`, commissionResult);
          
          if (commissionResult.commissions && commissionResult.commissions.length > 0) {
            logger.info(`Created ${commissionResult.commissions.length} commission(s) for client ${user.userID}`, {
              commissions: commissionResult.commissions.map(c => ({ 
                partnerId: c.partnerID, 
                amount: c.amount, 
                type: c.invoiceType 
              }))
            });
          } else {
            logger.warn(`No commissions created for client ${user.userID}: ${commissionResult.message}`);
          }
        } catch (commissionError) {
          logger.error('Error creating commission:', { 
            clientId: user.userID, 
            error: commissionError.message,
            stack: commissionError.stack
          });
        }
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
    if (!req.body) {
      return res.status(400).json({ message: 'No request body received' });
    }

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
    if (!req.body) {
      return res.status(400).json({ message: 'No request body received' });
    }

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
    logger.info('Received data on Cashfree return URL:', req.body);

 
    if (!req.body) {
      logger.warn('No request body received in return URL');
      return res.redirect(`${process.env.FRONTEND_URL}/client/dashboard/subscription?status=error&message=NoData`);
    }

    const { cf_status, cf_subscriptionId } = req.body;

   
    if (cf_status === 'ACTIVE' && cf_subscriptionId) {
      const user = await User.findOne({ where: { cashfreeSubscriptionID: cf_subscriptionId } });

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