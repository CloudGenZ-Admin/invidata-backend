import env from '../config/env'; 
import axios from 'axios';

export const sendOTPSMS = async (mobile, otp) => {
  try {
    const url = 'https://www.fast2sms.com/dev/bulkV2';
    
    const payload = {
      route: 'dlt',
      sender_id: env.FAST2SMS_SENDER_ID,
      message: `Your OTP is ${otp}`,
      variables_values: `${otp}|`,
      schedule_time: '',
      flash: 0,
      numbers: mobile
    };

    const headers = {
      authorization: env.FAST2SMS_API_KEY,
      'Content-Type': 'application/json'
    };

    const response = await axios.post(url, payload, { headers });

    if (response.data.return) {
      console.log(`SMS sent successfully to ${mobile}`);
      return { success: true, message: `SMS sent to ${mobile}` };
    } else {
      console.log(`SMS sending failed: ${response.data.message}`);
      return { success: false, message: response.data.message };
    }
  } catch (error) {
    console.error('Error sending SMS:', error.message);
    return { success: false, message: error.message };
  }
};
