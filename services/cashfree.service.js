import axios from 'axios';
import crypto from 'crypto';
import env from '../config/env.js';
import logger from '../utils/logger.js';

const CASHFREE_API_URL = env.CASHFREE_API_URL || 'https://sandbox.cashfree.com/pg';
const CASHFREE_CLIENT_ID = env.CASHFREE_CLIENT_ID;
const CASHFREE_CLIENT_SECRET = env.CASHFREE_CLIENT_SECRET;
const CASHFREE_WEBHOOK_SECRET = env.CASHFREE_WEBHOOK_SECRET;

const cashfreeAxios = axios.create({
  baseURL: CASHFREE_API_URL,
  headers: {
    'Content-Type': 'application/json',
    'x-api-version': '2025-01-01',
    'x-client-id': CASHFREE_CLIENT_ID,
    'x-client-secret': CASHFREE_CLIENT_SECRET,
  },
});


export const createSubscription = async (subscriptionDetails) => {
  try {
    const response = await cashfreeAxios.post('/subscriptions', subscriptionDetails);
    const sessionId = response.data.subscription_session_id || response.data.payment_session_id;

    if (!sessionId) {
      logger.error("No session ID returned from Cashfree API", { subscriptionDetails, responseData: response.data });
      throw new Error("No session ID returned from Cashfree API");
    }

    logger.info("Subscription created successfully", { sessionId });
    return sessionId;
  } catch (error) {
    logger.error("Cashfree Create Subscription Error", { message: error.message, data: error.response?.data });
    throw new Error(error.response?.data?.message || 'Failed to create subscription');
  }
};


export const createPaymentLink = async (linkDetails) => {
  try {
    logger.info("2.Creating payment link", { linkDetails });
    const response = await cashfreeAxios.post('/links', linkDetails);

    if (!response.data.link_url) {
      logger.error("No link_url returned from Cashfree", { linkDetails, responseData: response.data });
      throw new Error("No link_url returned from Cashfree");
    }

    logger.info("Payment link created successfully", { linkUrl: response.data.link_url });
    return response.data;
  } catch (error) {
    logger.error("Cashfree Create Payment Link Error", { message: error.message, data: error.response?.data });
    throw new Error(error.response?.data?.message || 'Failed to create payment link');
  }
};

export const fetchPaymentLinkDetails = async (linkId) => {
  try {
    const response = await cashfreeAxios.get(`/links/${linkId}`);
    logger.info("Fetched payment link details", { linkId });
    return response.data;
  } catch (error) {
    logger.error("Cashfree Fetch Payment Link Error", {
      linkId,
      message: error.message,
      data: error.response?.data,
    });
    throw new Error(error.response?.data?.message || "Failed to fetch payment link details");
  }
};






export const cancelSubscription = async (subscriptionId) => {
  try {
    logger.info("Cancelling subscription", { subscriptionId });
    const response = await cashfreeAxios.post(
      `/subscriptions/${subscriptionId}/manage`,
      {
        subscription_id: subscriptionId,
        action: "CANCEL",
      }
    );

    logger.info("Subscription cancelled successfully", {
      subscriptionId,
      responseData: response.data,
    });
    return response.data;
  } catch (error) {
    logger.error("Cashfree Cancel Subscription Error", {
      subscriptionId,
      message: error.message,
      data: error.response?.data,
    });
    throw new Error(
      error.response?.data?.message || "Failed to cancel subscription"
    );
  }
};


export const verifyWebhookSignature = (headers, rawBody) => {
  const signature = headers['x-webhook-signature'];
  const timestamp = headers['x-webhook-timestamp'];

  if (!signature || !timestamp || !CASHFREE_CLIENT_SECRET) {
    logger.warn("Webhook signature verification failed: missing data");
    return false;
  }

  const dataToSign = `${timestamp}${rawBody}`;
  const expectedSignature = crypto
    .createHmac('sha256', CASHFREE_CLIENT_SECRET)
    .update(dataToSign)
    .digest('base64');

  const isValid = signature === expectedSignature;

  if (!isValid) {
    logger.warn("Invalid webhook signature detected", { signature, expectedSignature });
  }

  return isValid;
};


export const fetchSubscriptionDetails = async (subscriptionId) => {
  try {
    const response = await cashfreeAxios.get(`/subscriptions/${subscriptionId}`);
    logger.info("Fetched subscription details successfully", { subscriptionId });
    return response.data;
  } catch (error) {
    logger.error("Cashfree Fetch Subscription Details Error", { subscriptionId, message: error.message, data: error.response?.data });
    throw new Error(error.response?.data?.message || 'Failed to fetch subscription details');
  }
}