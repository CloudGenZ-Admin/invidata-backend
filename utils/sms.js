// import twilio from 'twilio';
// import env from '../config/env.js';

// const client = twilio(env.TWILIO_SID, env.TWILIO_AUTH_TOKEN);

// export const sendOTPSMS = async (mobile, otp) => {
  // await client.messages.create({
  //   body: `Your OTP is ${otp}`,
  //   from: env.TWILIO_PHONE,
  //   to: `+91${mobile}`
  // });
//   
// };

export const sendOTPSMS = async (mobile) => {
  console.log(`(Mock) SMS to ${mobile}: Your OTP is 123456`);
  return {
    success: true,
    message: `Mock SMS sent to ${mobile} with OTP: 123456`
  };
};

