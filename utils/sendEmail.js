import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

export const sendOTPEmail = async (to, otp) => {
  const mailOptions = {
    from: `"Invidata Security" <${process.env.EMAIL_USER}>`,
    to,
    subject: 'Your 2FA OTP Code',
    text: `Your OTP code is: ${otp}. It will expire in 5 minutes.`
  };

  await transporter.sendMail(mailOptions);
};
