import { generateSubUserToken } from '../utils/tokenUtils.js';
import axios from 'axios';
import logger from './logger.js';
import env from '../config/env.js';

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';


export const sendEmail = async (to, subject, html) => {
  if (!env.BREVO_SENDER_EMAIL) {
    logger.error("Brevo API key or sender email not configured.");
    throw new Error("Email service is not configured.");
  }

  const payload = {
    sender: {
      name: env.BREVO_SENDER_NAME || "Website Contact Form",
      email: env.BREVO_SENDER_EMAIL, 
    },
    to: [{ email: to }], 
    subject,
    htmlContent: html,
  };

  const headers = {
    accept: "application/json",
    "api-key": env.BREVO_API_KEY,
    "content-type": "application/json",
  };

  try {
    await axios.post(BREVO_API_URL, payload, { headers });
    logger.info(`Email sent to ${to} with subject "${subject}"`);
    return true;
  } catch (error) {
    const errorMessage = error.response?.data?.message || error.message;
    logger.error(`Error sending email to ${to}: ${errorMessage}`, error.response?.data);
    throw new Error("Could not send email.");
  }
};


export const sendEmailUsingTemplate = async (to, templateId, params = {}) => {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
    logger.error('Brevo API key or sender email not configured.');
    throw new Error('Email service is not configured.');
  }

  const payload = {
    sender: { name: env.BREVO_SENDER_NAME || 'Invidata', email: env.BREVO_SENDER_EMAIL },
    to: [{ email: to }],
    templateId,
    params,
  };

  const headers = {
    accept: 'application/json',
    'api-key': env.BREVO_API_KEY,
    'content-type': 'application/json',
  };

  try {
    const response = await axios.post(BREVO_API_URL, payload, { headers });
    logger.info(`Email sent to ${to} via template ${templateId}`);
    return true;
  } catch (error) {
    const errorMessage = error.response?.data?.message || error.message;
    logger.error(`Error sending email to ${to}: ${errorMessage}`, error.response?.data);
    throw new Error('Could not send email.');
  }
};


export const sendPayoutSubmissionEmail = async (partnerName, month, year, totalAmount) => {
  const subject = 'New Payout Request Submitted';
  const htmlContent = `
    <p>Hello Admin,</p>
    <p>The partner <strong>${partnerName}</strong> has submitted a payout request for <strong>${month}/${year}</strong> totaling <strong> ₹ ${totalAmount}</strong>.</p>
    <p>Please review and approve the payout.</p>
    <p><a href="${env.FRONTEND_URL}/admin/dashboard/commissions" style="background-color: #dc2626; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin: 10px 0;">Review Partner Profile</a></p>
    <p><strong>Invidata System Notification</strong></p>
  `;

  const adminEmail = env.BREVO_SENDER_EMAIL;

  try {
    await sendEmail(adminEmail, subject, htmlContent);
    logger.info(`Payout submission notification email sent to admin (${adminEmail})`);
  } catch (error) {
    logger.error(`Failed to send payout submission email to admin: ${error.message}`);
  }
};

export const sendPartnerProfileCompletionEmail = async (partnerName, partnerEmail, partnerId) => {
  const subject = 'Partner Profile Completed - Action Required';
  const htmlContent = `
    <p>Hello Admin,</p>
    <p>The partner <strong>${partnerName}</strong> (ID: ${partnerId}) has successfully completed their profile.</p>
    <p>Email: ${partnerEmail}</p>
    <p>Their profile status is now <strong>"Pending"</strong> for your review and approval.</p>
    <p>Please log in to the admin panel to review the partner's submitted documents and profile details.</p>
    <p><a href="${env.FRONTEND_URL}/admin/dashboard/partners" style="background-color: #dc2626; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin: 10px 0;">Review Partner Profile</a></p>
    <p><strong>Invidata System Notification</strong></p>
  `;

  const adminEmail = env.BREVO_SENDER_EMAIL;

  try {
    await sendEmail(adminEmail, subject, htmlContent);
    logger.info(`Partner profile completion notification email sent to admin (${adminEmail}) for partner ${partnerId}`);
  } catch (error) {
    logger.error(`Failed to send partner profile completion email to admin for partner ${partnerId}: ${error.message}`);
  }
};




// 1️ Email Verification (OTP)
export const sendVerificationEmail = async (email, otp, userName) => {
  await sendEmailUsingTemplate(email, 1, { userName, otp, expiryTime: '10 minutes' });
};

// 2️ Referral Invitation (Client)
export const sendReferralInvitationEmail = async (to, userName, partnerName, inviteUrl, expiryTime = '24 hours') => {
  await sendEmailUsingTemplate(to, 2, { userName, partnerName, inviteUrl, expiryTime });
};

// 3️ Referral Success (Partner Notification)
export const sendPartnerReferralSuccessEmail = async (partnerEmail, partnerName, newUserFullName, newUserEmail) => {
  await sendEmailUsingTemplate(partnerEmail, 3, { partnerName, newUserFullName, newUserEmail });
};

// 4️ Sub-Distributor Invitation
export const sendSubDistributorInvitationEmail = async (to, parentPartnerName, inviteUrl, expiryTime = '24 hours') => {
  await sendEmailUsingTemplate(to, 4, { parentPartnerName, inviteUrl, expiryTime });
};

// 5️ Sub-Distributor Success (Parent Notification)
// export const sendParentPartnerSubDistributorSuccessEmail = async (
//   parentPartnerEmail,
//   parentPartnerName, 
//   newSubDistributorName, 
//   newSubDistributorEmail
// ) => {
//   await sendEmailUsingTemplate(parentPartnerEmail, 5, { parentPartnerName, newSubDistributorName, newSubDistributorEmail });
// };


export const sendParentPartnerSubDistributorSuccessEmail = async (
  parentPartnerEmail,
  parentPartnerName, 
  newSubDistributorName, 
  newSubDistributorEmail
) => {
  const payload = { parentPartnerName, newSubDistributorName, newSubDistributorEmail };
  
  try {
    logger.info(`Sending Sub-Distributor Success Email to ${parentPartnerEmail}`, { payload, templateId: 5 });
    
    const result = await sendEmailUsingTemplate(parentPartnerEmail, 5, payload);
    
    logger.info(`Successfully sent Sub-Distributor Success Email to ${parentPartnerEmail}`, { result });
  } catch (error) {
    logger.error(`Failed to send Sub-Distributor Success Email to ${parentPartnerEmail}`, {
      payload,
      error: error.message,
      stack: error.stack,
    });
    throw error; // rethrow to let calling function handle it
  }
};


// 6️ Partner Status – Approved
export const sendPartnerStatusApprovedEmail = async (toEmail, partnerName) => {
  await sendEmailUsingTemplate(toEmail, 6, { partnerName, loginUrl: `${env.FRONTEND_URL}/partner/signin` });
};

// 7️ Partner Status – Rejected
export const sendPartnerStatusRejectedEmail = async (toEmail, partnerName, rejectionReason) => {
  await sendEmailUsingTemplate(toEmail, 7, { partnerName, rejectionReason });
};

// 8️ Partner Created by Admin
export const sendPartnerCreatedByAdminEmail = async (toEmail, partnerName) => {
  await sendEmailUsingTemplate(toEmail, 8, { partnerName, loginUrl: `${env.FRONTEND_URL}/partner/signin` });
};

// 9️ Client Assigned to Partner
export const sendClientAssignedToPartnerEmail = async (clientEmail, clientName, partnerName) => {
  await sendEmailUsingTemplate(clientEmail, 9, { partnerName, clientName, loginUrl: `${env.FRONTEND_URL}/signin` });
};

//  Client Created by Admin
export const sendClientCreatedByAdminEmail = async (clientEmail, clientName) => {
  await sendEmailUsingTemplate(clientEmail, 10, { clientName, loginUrl: `${env.FRONTEND_URL}/signin` });
};

// Sub-User Confirmation
export const sendSubUserConfirmationEmail = async (subUser, owner) => {
  const token = generateSubUserToken(subUser, owner);
  const baseUrl = `${env.FRONTEND_URL}/subuser/confirm?token=${token}`;

  await sendEmailUsingTemplate(subUser.userEmail, 9, {
    partnerName: owner.userFullname,      
    clientName: subUser.userFullname,    
    acceptUrl: `${baseUrl}&action=accept`,
    cancelUrl: `${baseUrl}&action=cancel`,
  });
};



export const sendPartnerStatusEmail = sendPartnerStatusApprovedEmail;
export const sendPartnerCreatedByAdminEmailAlias = sendPartnerCreatedByAdminEmail; // optional alias if needed
