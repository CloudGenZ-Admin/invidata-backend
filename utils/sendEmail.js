import { generateSubUserToken } from '../utils/tokenUtils.js';
import axios from 'axios';
import logger from './logger.js';
import env from '../config/env.js';
const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';



export const sendEmail = async (to, subject, html) => {

  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
    logger.error('Brevo API key or sender email is not configured in environment variables.');
    throw new Error('Email service is not configured.');
  }

 
  const payload = {
    sender: {
      name: env.BREVO_SENDER_NAME || 'Your App Name',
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
   
    const errorMessage = error.response?.data?.message || error.message;
    logger.error(`Error sending email to ${to} via Brevo: ${errorMessage}`, error.response?.data);
    throw new Error('Could not send email.');
  }
};



export const sendVerificationEmail = async (email, otp) => {
    const subject = 'Verify Your Email Address';
    const htmlBody = `
        <h1>Welcome to the Invidata !</h1>
        <p>Thank you for signing up. Please use the following OTP to verify your email address:</p>
        <h2 style="color: #333; font-size: 28px; letter-spacing: 2px;"><strong>${otp}</strong></h2>
        <p>This OTP is valid for 10 minutes.</p>
        <p>If you did not request this, please ignore this email.</p>
    `;

    await sendEmail(email, subject, htmlBody);
};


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



export const sendSubDistributorInvitationEmail = async (to, parentPartnerName, url) => {
    const subject = `Invitation to become a Partner from ${parentPartnerName}`;
    const htmlBody = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6;">
            <h2>Hello,</h2>
            <p>You have been invited by <strong>${parentPartnerName}</strong> to join our platform as a partner.</p>
            <p>Please click the button below to complete your registration and set up your account:</p>
            <p style="text-align: center;">
                <a href="${url}" style="display: inline-block; background-color: #28a745; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">
                    Complete Your Registration
                </a>
            </p>
            <p>If the button doesn't work, copy and paste this link into your browser:</p>
            <p style="word-break: break-all;"><a href="${url}">${url}</a></p>
            <p>This invitation link is valid for 24 hours.</p>
            <p>If you were not expecting this invitation, you can safely ignore this email.</p>
            <p>Thank you!</p>
        </div>
    `;

    await sendEmail(to, subject, htmlBody);
};



export const sendParentPartnerSubDistributorSuccessEmail = async (
    parentPartnerEmail,
    parentPartnerName,
    newSubDistributorName,
    newSubDistributorEmail
) => {
    const subject = 'Success! Your invited partner has completed their registration.';
    const htmlBody = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6;">
            <h2>Hello ${parentPartnerName},</h2>
            <p>Great news! The partner you invited, <strong>${newSubDistributorName}</strong> (email: ${newSubDistributorEmail}), has successfully completed their registration.</p>
            <p>Their account is now in <strong>'Pending'</strong> status and awaits final review and approval from our admin team.</p>
            <p>Thank you for helping us grow our partner network!</p>
        </div>
    `;

    await sendEmail(parentPartnerEmail, subject, htmlBody);
};



export const sendPartnerStatusEmail = async (toEmail, partnerName, status, rejectionReason = '') => {
    let subject = '';
    let htmlBody = '';

   
    const partnerLoginUrl = `${env.FRONTEND_URL}/partner/signin`;

    if (status === 'Approved') {
        subject = 'Congratulations! Your Partner Account has been Approved';
        htmlBody = `
            <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                <h2>Hello ${partnerName},</h2>
                <p>We are delighted to inform you that your partner account has been reviewed and <strong>approved</strong>!</p>
                <p>You can now log in to your partner dashboard to access all features, including generating referral links and managing your clients.</p>
                <p style="text-align: center; margin: 25px 0;">
                    <a href="${partnerLoginUrl}" style="display: inline-block; background-color: #28a745; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">
                        Go to Partner Dashboard
                    </a>
                </p>
                <p>We look forward to a successful partnership!</p>
            </div>
        `;
    } else if (status === 'Rejected') {
        subject = 'Update on Your Partner Account Application';
        htmlBody = `
            <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                <h2>Hello ${partnerName},</h2>
                <p>Thank you for your interest in our partner program. 
                After a careful review of your application, 
                we regret to inform you that we are unable to 
                approve your account at this time.</p>
                ${rejectionReason ? `<p><strong>Reason:</strong> ${rejectionReason}</p>` : ''}
                <p>If you have any questions or believe this was an error, please contact our support team.</p>
                <p>We appreciate your understanding.</p>
            </div>
        `;
    } else {
      
        logger.info(`No email template configured for partner status: '${status}'. Skipping email to ${toEmail}.`);
        return;
    }

    await sendEmail(toEmail, subject, htmlBody);
};

export const sendPartnerCreatedByAdminEmail = async (toEmail, partnerName) => {
  const subject = 'Your Partner Account Has Been Created';

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6;">
      <h2>Hello ${partnerName},</h2>
      <p>Your partner account has been successfully created by our admin team.</p>
      <p>Please verify your email address to start using your account.</p>
      <p style="text-align: center; margin: 20px 0;">
        <a href="${env.FRONTEND_URL}/partner/signin" 
           style="display: inline-block; background-color: #007bff; color: white; 
                  padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">
          Verify Email
        </a>
      </p>
      <p>Thank you and welcome aboard!</p>
    </div>
  `;

  await sendEmail(toEmail, subject, htmlContent);
};


export const sendClientAssignedToPartnerEmail = async (clientEmail, clientName, partnerName) => {
  const subject = 'You Have Been Assigned to a Partner';

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6;">
      <h2>Hello ${clientName},</h2>
      <p>We are pleased to inform you that your account has been assigned to our partner <strong>${partnerName}</strong>.</p>
      <p>Your partner will be able to assist you with your account, provide guidance, and offer support whenever you need it.</p>
      <p>You can log in to your account using the link below:</p>
      <p style="text-align: center; margin: 20px 0;">
        <a href="${env.FRONTEND_URL}/signin"
           style="display: inline-block; background-color: #007bff; color: white; 
                  padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">
          Go to My Account
        </a>
      </p>
      <p>If you have any questions, feel free to contact your partner directly or reach out to our support team.</p>
      <p>Welcome aboard!</p>
    </div>
  `;

  await sendEmail(clientEmail, subject, htmlContent);
};


export const sendClientCreatedByAdminEmail = async (clientEmail, clientName) => {
  const subject = 'Your Account Has Been Created';

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6;">
      <h2>Hello ${clientName},</h2>
      <p>We’re excited to let you know that your account has been successfully created by our admin team.</p>
      <p>Please verify your email to activate your account and start using our services.</p>
      <p style="text-align: center; margin: 20px 0;">
        <a href="${env.FRONTEND_URL}/signin" 
           style="display: inline-block; background-color: #28a745; color: white; 
                  padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">
          Verify Email
        </a>
      </p>
      <p>Welcome to our platform, and we look forward to working with you!</p>
    </div>
  `;

  await sendEmail(clientEmail, subject, htmlContent);
};

export const sendSubUserConfirmationEmail = async (subUser, owner) => {
  const token = generateSubUserToken(subUser, owner);

  const confirmUrl = `${env.FRONTEND_URL}/subuser/confirm?token=${token}`;
  const html = `
    <h2>Hello ${subUser.userFullname},</h2>
    <p>${owner.userFullname} wants to add you as a Sub User.</p>
    <p>
      Click <a href="${confirmUrl}&action=accept">Accept</a> to become a Sub User, 
      or <a href="${confirmUrl}&action=cancel">Cancel</a> to decline.
    </p>
    <p><small>This link is valid for 24 hours.</small></p>
  `;

  await sendEmail(subUser.userEmail, 'Confirm Sub User Invitation', html);
};