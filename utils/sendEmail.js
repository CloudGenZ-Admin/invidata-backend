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

/**
 * @description Sends a referral invitation email to a potential new client.
 * @param {string} to - The potential client's email address.
 * @param {string} partnerName - The name of the partner who is referring.
 * @param {string} url - The unique registration URL with the referral code.
 */
export const sendReferralInvitationEmail = async (to, partnerName, url) => {
  const subject = `You've been invited by ${partnerName} to join us!`;
  const htmlBody = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6;">
        <h2>Hello,</h2>
        <p>You have been personally invited by <strong>${partnerName}</strong> to create an account with us.</p>
        <p>Get started by clicking the button below to complete your registration:</p>
        <p style="text-align: center;">
            <a href="${url}" style="display: inline-block; background-color: #007bff; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">Register Now</a>
        </p>
        <p>If you were not expecting this invitation, you can safely ignore this email.</p>
        <p>Thank you!</p>
    </div>
  `;

  await sendEmail(to, subject, htmlBody);
};

/**
 * @description Sends a notification to the partner after their referred user registers.
 * @param {string} partnerEmail - The partner's email address.
 * @param {string} partnerName - The partner's full name.
 * @param {string} newUserFullName - The full name of the newly registered user.
 * @param {string} newUserEmail - The email of the newly registered user.
 */
export const sendPartnerReferralSuccessEmail = async (partnerEmail, partnerName, newUserFullName, newUserEmail) => {
    const subject = 'Congratulations! Your referred user has registered!';
    const htmlBody = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6;">
        <h2>Hello ${partnerName},</h2>
        <p>Great news! The user you referred, <strong>${newUserFullName}</strong> (using email: ${newUserEmail}), has successfully registered on our platform.</p>
        <p>This is the first step. You will be updated once they complete their verification and subscribe to a plan.</p>
        <p>Thank you for being a valuable partner!</p>
    </div>
    `;

    await sendEmail(partnerEmail, subject, htmlBody);
};