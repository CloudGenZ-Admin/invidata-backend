import nodemailer from 'nodemailer';
import env from '../config/env.js'; 

const transporter = nodemailer.createTransport({
  host: env.EMAIL_HOST,   
  port: env.EMAIL_PORT,  
  secure: false,          
  auth: {
    user: env.EMAIL_USER, 
    pass: env.EMAIL_PASS, 
  },
});


export const sendOTPEmail = async (to, otp) => {
  const mailOptions = {
    from: `"Invidata Security" <${env.EMAIL_USER}>`, 
    to,
    subject: 'Your OTP Code',
    text: `Your OTP code is: ${otp}. It expires in 5 minutes.`,
    html: `<p>Your OTP code is: <b>${otp}</b>. It expires in 5 minutes.</p>`
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log('✅ OTP mail sent: ', info.messageId);
    return info;
  } catch (error) {
    console.error(' Error sending OTP email: ', error);
    throw error;
  }
};

