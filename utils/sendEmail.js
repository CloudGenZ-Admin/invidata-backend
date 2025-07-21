import axios from 'axios';
import logger from './logger.js';
import env from '../config/env.js';
const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';



export const sendEmail = async (to, subject, html) => {
  // Check if the essential environment variables are set
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
    logger.error('Brevo API key or sender email is not configured in environment variables.');
    throw new Error('Email service is not configured.');
  }

  // This is the data structure Brevo's API expects
  const payload = {
    sender: {
      name: env.BREVO_SENDER_NAME || 'Your App Name', // Use the name from env or a default
      email: env.BREVO_SENDER_EMAIL,
    },
    to: [
      {
        email: to,
      },
    ],
    subject: subject,
    htmlContent: html, 
  };

  // These are the required headers for authentication
  const headers = {
    'accept': 'application/json',
    'api-key': env.BREVO_API_KEY,
    'content-type': 'application/json',
  };

  try {
    const response = await axios.post(BREVO_API_URL, payload, { headers });
    logger.info(`Email sent to ${to} via Brevo. Message ID: ${response.data.messageId}`);
    return true;
  } catch (error) {
    // Axios wraps the error. The actual API error is in `error.response.data`.
    const errorMessage = error.response?.data?.message || error.message;
    logger.error(`Error sending email to ${to} via Brevo: ${errorMessage}`, error.response?.data);
    throw new Error('Could not send email.');
  }
};

//  Sends a verification OTP email.


export const sendVerificationEmail = async (email, otp) => {
    const subject = 'Verify Your Email Address';
    const htmlBody = `
        <h1>Welcome to the Partner Program!</h1>
        <p>Thank you for signing up. Please use the following OTP to verify your email address:</p>
        <h2 style="color: #333; font-size: 28px; letter-spacing: 2px;"><strong>${otp}</strong></h2>
        <p>This OTP is valid for 10 minutes.</p>
        <p>If you did not request this, please ignore this email.</p>
    `;

    await sendEmail(email, subject, htmlBody);
};