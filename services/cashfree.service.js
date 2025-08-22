import axios from 'axios';
import crypto from 'crypto';
import env from '../config/env.js';
import logger from '../utils/logger.js';

const CASHFREE_API_URL = env.CASHFREE_API_URL || 'https://sandbox.cashfree.com/pg';
const CASHFREE_CLIENT_ID = env.CASHFREE_CLIENT_ID;
const CASHFREE_CLIENT_SECRET = env.CASHFREE_CLIENT_SECRET;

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
    logger.info('Sending create subscription request to Cashfree', {
      apiVersion: '2025-01-01',
      clientIdSet: !!CASHFREE_CLIENT_ID,
      data: subscriptionDetails,
    });

    const response = await cashfreeAxios.post('/subscriptions', subscriptionDetails);
    
    logger.info('Cashfree create subscription response received', { data: response.data });
    
    const sessionId = response.data.subscription_session_id || response.data.payment_session_id;
    
    if (!sessionId) {
      logger.error('No session ID found in Cashfree subscription response', { responseData: response.data });
      throw new Error('No session ID returned from Cashfree API');
    }
    
    return sessionId;
  } catch (error) {
    logger.error('Cashfree Service Error - Create Subscription', {
      message: error.message,
      responseData: error.response?.data,
      status: error.response?.status,
    });
    
    if (error.response?.status === 401) {
      throw new Error('Cashfree authentication failed. Check your API credentials.');
    } else if (error.response?.data?.message) {
      throw new Error(`Cashfree API error: ${error.response.data.message}`);
    }
    
    throw new Error('Failed to create Cashfree subscription.');
  }
};


export const createOrder = async (orderDetails) => {
  try {
    console.log('Creating Cashfree order:', orderDetails);
    
    const response = await cashfreeAxios.post('/orders', orderDetails);
    
    console.log('Cashfree Order Response:', response.data);
    
    const sessionId = response.data.payment_session_id;
    
    if (!sessionId) {
      console.error('No payment session ID found in order response:', response.data);
      throw new Error('No payment session ID returned from Cashfree API');
    }
    
    return sessionId;
  } catch (error) {
    console.error('Cashfree Error - Create Order:', {
      message: error.message,
      response: error.response?.data,
      status: error.response?.status
    });
    
    if (error.response?.status === 401) {
      throw new Error('Cashfree authentication failed. Check your API credentials.');
    } else if (error.response?.status === 400) {
      throw new Error(`Cashfree API validation error: ${JSON.stringify(error.response.data)}`);
    } else if (error.response?.data?.message) {
      throw new Error(`Cashfree API error: ${error.response.data.message}`);
    }
    
    throw new Error('Failed to create Cashfree order.');
  }
};


export const verifyWebhookSignature = (headers, rawBody) => {
  const signature = headers['x-webhook-signature'];
  const timestamp = headers['x-webhook-timestamp'];
  const secret = env.CASHFREE_WEBHOOK_SECRET;

  if (!signature || !timestamp || !secret) {
    logger.error('Webhook signature verification failed: Missing headers or secret key.');
    return false;
  }

  try {
    const dataToSign = `${timestamp}${rawBody}`;
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(dataToSign)
      .digest('base64');

    const isValid = signature === expectedSignature;
    if (!isValid) {
        logger.warn('Webhook signature mismatch', { received: signature, expected: expectedSignature });
    }
    return isValid;
  } catch (error) 

{
    logger.error('Error during webhook signature verification', { error: error.message });
    return false;
  }
};