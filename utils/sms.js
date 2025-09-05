import env from '../config/env.js'; 
import axios from 'axios';

export const sendOTPSMS = async (mobile, otp) => {
  try {
    const url = 'https://www.fast2sms.com/dev/bulkV2';
    
   
    const params = new URLSearchParams({
      authorization: env.FAST2SMS_API_KEY,
      sender_id: env.FAST2SMS_SENDER_ID,
      message: env.FAST2SMS_MESSAGE_ID, 
      variables_values: `${otp}`,
      route: 'dlt',
      numbers: mobile
    });

   
    const response = await axios.get(`${url}?${params.toString()}`);

    if (response.data.return) {
      console.log(`SMS sent successfully to ${mobile}`, response.data);
      return { success: true, message: `SMS sent to ${mobile}`, request_id: response.data.request_id };
    } else {
      console.log(`SMS sending failed:`, response.data);
      return { success: false, message: response.data.message || 'SMS sending failed' };
    }
  } catch (error) {
    console.error('Error sending SMS:', error.response?.data || error.message);
    return { success: false, message: error.response?.data?.message || error.message };
  }
};