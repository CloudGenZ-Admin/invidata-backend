import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { v4 as uuidv4 } from 'uuid';
import { CREATE_SUBSCRIPTION_ENDPOINT } from '../../constant/CASHFREE_ENDPOINT.js';

const User = db.User;

// POST /client-dash/subscribe
export const purchaseSubscription = async (req, res) => {
  try {
    const { userCount, discountCode } = req.body;
    const user = req.user;

    if (!userCount || !user) {
      return res.status(400).json({ message: 'Missing required fields.' });
    }

    // Debug logging
    logger.info('Purchase subscription request:', { 
      userId: user.userID, 
      userCount, 
      discountCode 
    });

    const {authPrice, renewalPrice} = calculatePrice(userCount, discountCode);

    if (authPrice > 100000) {
      // We need to use payment gateway
      // No auto renewal
    }

    else {
      const options = {
        method: 'POST',
        headers: {
          'x-api-version': "2025-01-01",
          'X-Client-Id': process.env.APP_ID,
          'X-Client-Secret': process.env.SECRET_KEY,
          'Content-Type': 'application/json'
        }
      }

      const body = {
        "subscription_id": uuidv4(),
        "customer_details" : {
          "customer_name": user.userFullname,
          "customer_phone": user.userMobile,
          "customer_email": user.userEmail,
        },
        "plan_details" : {
          "plan_name": "INVIManager",
          "plan_type": "PERIODIC",
          "plan_amount": renewalPrice,
          "plan_max_amount": renewalPrice,
          "plan_intervals": 1,
          "plan_interval_type": "YEAR",
          "plan_currency": "INR"
        },
        "authorization_details" : {
          "authorization_amount": authPrice,
          "authorization_amount_refund": false
        },
        "subscription_meta" : {
          "return_url": "https://test.com/",
          "notify_url": "https://your-backend.com/webhook/subscription-status",

        },
        "subscription_first_charge_time": new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString(),
        "subscription_tags" : {
          "userID": user.userID.toString(),
          "userEmail":user.userEmail
        }
      }
      console.log(user);
      console.log(body);
      options['body'] = JSON.stringify(body);
      console.log(options);

      const response = await fetch(process.env.CASHFREE_ENDPOINT+ CREATE_SUBSCRIPTION_ENDPOINT, options);
      const data = await response.json();
      console.log(data);

      res.status(200).json({ message: 'Subscription purchased successfully.', data });
    }



  } catch (err) {
    logger.error('Purchase subscription error:', err);
    res.status(500).json({ message: 'Error purchasing subscription.' });
  }
};

const calculatePrice = (userCount, discountCode) => {
  let renewalPrice = userCount == 1 ? 12000 : 900 * 12 * userCount;
  let authPrice = discountCode ? applyDiscount(renewalPrice, discountCode) : renewalPrice;
  return {authPrice: authPrice, renewalPrice: renewalPrice};
}

const applyDiscount = (basePrice, discountCode) => {
  return basePrice;
}

// POST /client-dash/credits
export const addCredits = async (req, res) => {
  try {
    const { amount } = req.body;
    const user = req.user;
    if (!amount || typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ message: 'Invalid amount.' });
    }
    user.shareCredit = (user.shareCredit || 0) + amount;
    await user.save();
    const { userPassword, ...subscription } = user.get({ plain: true });
    res.status(200).json({ message: 'Credits added successfully.', subscription });
  } catch (err) {
    logger.error('Add credits error:', err);
    res.status(500).json({ message: 'Error adding credits.' });
  }
};

// POST /client-dash/users
export const addUsers = async (req, res) => {
  try {
    const { count } = req.body;
    
    // Refresh user data from database to ensure we have the latest state
    const user = await User.findByPk(req.user.userID, {
      attributes: { 
        exclude: [
          'userPassword', 'otp', 'otpExpiresAt', 'resetToken', 'resetTokenExpiresAt',
          'userEmailOtp', 'userMobileOtp', 'userEmailOtpExpiresAt', 'userMobileOtpExpiresAt'
        ] 
      },
    });
    
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }
    
    // Debug logging
    logger.info('Add users request:', { 
      userId: user.userID, 
      userType: user.userType, 
      maxSubUser: user.maxSubUser,
      count 
    });
    
    if (!count || typeof count !== 'number' || count <= 0) {
      return res.status(400).json({ message: 'Invalid user count.' });
    }
    
    if (user.userType !== 'Multiple User') {
      logger.warn('User type mismatch:', { 
        expected: 'Multiple User', 
        actual: user.userType,
        userId: user.userID 
      });
      return res.status(403).json({ message: 'Only multi-user plans can add users.' });
    }
    
    user.maxSubUser = (user.maxSubUser || 1) + count;
    await user.save();
    const { userPassword, ...subscription } = user.get({ plain: true });
    res.status(200).json({ message: 'Users added successfully.', subscription });
  } catch (err) {
    logger.error('Add users error:', err);
    res.status(500).json({ message: 'Error adding users.' });
  }
};


// Web Hook for Cashfree Subscription
export const handleCashfreeWebhook = async (req, res) => {
  try {
    const data = req.body;
    logger.info("Received webhook:", data);

    const event = data?.event;
    const subscriptionId = data?.data?.subscription_id;
    const userID = data?.data?.subscription_tags?.userID;

    if (!subscriptionId || !userID || event !== 'SUBSCRIPTION.ACTIVATED') {
      return res.status(400).json({ message: 'Invalid webhook data.' });
    }

    const user = await User.findByPk(userID);
    if (!user) {
      logger.warn('User not found for webhook subscription ID:', subscriptionId);
      return res.status(404).json({ message: 'User not found.' });
    }

    user.cashfreeSubscriptionID = subscriptionId;
    user.subscriptionExpiryDate = new Date(new Date().setFullYear(new Date().getFullYear() + 1));
    user.userSubscribedManager = 'Yes';

    await user.save();

    logger.info(`User ${userID} updated with subscription.`);

    return res.status(200).json({ 
      message: 'Subscription updated successfully.',
      subscription_id: subscriptionId,
      payment_session_id: paymentInfo?.payment_session_id || null,
      payment_id: paymentInfo?.payment_id || null,
      payment_status: paymentInfo?.payment_status || null
     });
  } catch (err) {
    logger.error('Webhook processing failed:', err);
    return res.status(500).json({ message: 'Internal server error.' });
  }
};