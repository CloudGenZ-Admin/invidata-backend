export const sendOTPSMS = async (mobile) => {
  console.log(`(Mock) SMS to ${mobile}: Your OTP is 123456`);
  return {
    success: true,
    message: `Mock SMS sent to ${mobile} with OTP: 123456`
  };
};

