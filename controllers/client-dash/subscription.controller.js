import db from "../../models/index.js";
import logger from "../../utils/logger.js";
import { v4 as uuidv4 } from "uuid";
import {
  createSubscription,
  createPaymentLink,
  verifyWebhookSignature,
  fetchSubscriptionDetails,
  cancelSubscription,
} from "../../services/cashfree.service.js";
import { Op } from "sequelize";
import { calculateCommission } from "../partner-dash/commission.controller.js";
import semaphore from "semaphore";

const User = db.User;
const DiscountCoupon = db.DiscountCoupon;
const SystemConfig = db.SystemConfig;
const PaymentTransaction = db.PaymentTransaction;
const Partner = db.Partner;
const sem = semaphore(1);

const calculateGST = (amount, state) => {
  if (state?.toLowerCase() === "maharashtra") {
    const cgst = (amount * 9) / 100;
    const sgst = (amount * 9) / 100;
    return {
      gstAmount: cgst + sgst,
      gstType: "CGST+SGST",
      breakdown: { cgst, sgst },
    };
  } else {
    const igst = (amount * 18) / 100;
    return {
      gstAmount: igst,
      gstType: "IGST",
      breakdown: { igst },
    };
  }
};

const calculateGSTByType = (amount, type) => {
  if (type?.toUpperCase() === "CGST+SGST") {
    const cgst = (amount * 9) / 100;
    const sgst = (amount * 9) / 100;
    return {
      gstAmount: cgst + sgst,
      gstType: "CGST+SGST",
      breakdown: { cgst, sgst },
    };
  } else {
    const igst = (amount * 18) / 100;
    return {
      gstAmount: igst,
      gstType: "IGST",
      breakdown: { igst },
    };
  }
};

const calculateGSTFromTotal = (totalPrice, gstType) => {
  let baseAmount, gstDetails;

  baseAmount = totalPrice / 1.18;
  gstDetails = calculateGSTByType(baseAmount, gstType);

  return {
    baseAmount: Number(baseAmount.toFixed(2)),
    ...gstDetails,
    totalAmount: Number(totalPrice.toFixed(2))
  };
};

const getDiscountDetails = async (basePrice, discountCode) => {
  if (!discountCode)
    return { finalPrice: basePrice, discountApplied: false, message: "No coupon provided." };

  const coupon = await DiscountCoupon.findOne({
    where: {
      couponCode: discountCode.toUpperCase().trim(),
      isActive: true,
      expiryDate: { [Op.gt]: new Date() },
      applicableTo: { [Op.in]: ["Client", "Both"] },
    },
  });

  if (!coupon)
    return { finalPrice: basePrice, discountApplied: false, message: "Invalid or expired coupon." };

  let finalPrice = basePrice;
  if (coupon.discountType === "Percentage")
    finalPrice -= (basePrice * parseFloat(coupon.discountValue)) / 100;
  else if (coupon.discountType === "Flat")
    finalPrice -= parseFloat(coupon.discountValue);

  return {
    finalPrice: Math.max(0, finalPrice),
    discountApplied: true,
    message: `Coupon '${discountCode}' applied successfully.`,
    type: coupon.discountType,
    value: coupon.discountValue,
  };
};

const calculatePrice = async (userCount, discountCode) => {
  const cfg = await SystemConfig.findOne();
  if (!cfg) throw new Error("System configuration not found");

  const basePrice =
    userCount === 1
      ? cfg.clientAnnualFee * 12
      : cfg.clientMonthlyFee * 12 * userCount;

  const discountInfo = await getDiscountDetails(basePrice, discountCode);

  return {
    authPrice: discountInfo.finalPrice,
    renewalPrice: basePrice,
    discountInfo,
  };
};

export const purchaseSubscription = async (req, res) => {
  try {
    const { userCount, discountCode } = req.body;
    const user = req.user;

    if (!user || !userCount || userCount < 1) {
      return res.status(400).json({ message: "User count must be positive." });
    }

    if (user.maxSubUser && userCount < user.maxSubUser) {
      return res.status(400).json({
        message: `You cannot downgrade users. Minimum allowed is ${user.maxSubUser}.`,
      });
    }


    const { authPrice, renewalPrice, discountInfo } = await calculatePrice(userCount, discountCode);
    const { gstAmount, gstType, breakdown } = calculateGST(authPrice, user.addressState);
    const totalPayable = authPrice + gstAmount;
    const finalRenewalPrice = calculateGSTByType(renewalPrice, gstType).gstAmount + renewalPrice

    if (discountCode && !discountInfo.discountApplied) {
      return res.status(400).json({ message: discountInfo.message });
    }

    const subscriptionPayload = {
      subscription_id: `sub_${user.userID}_${Date.now()}`,
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile || '1111111111',
        customer_name: user.userFullname || user.userName || "INVI User",
      },
      plan_details: {
        plan_name: userCount === 1 ? "Single User Plan" : "Multi User Plan",
        plan_type: "PERIODIC",
        plan_amount: finalRenewalPrice,
        plan_max_amount: finalRenewalPrice,
        plan_max_cycles: 0,
        plan_intervals: 1,
        plan_interval_type: "YEAR",
        plan_currency: "INR",
        plan_note: "Annual Subscription",
      },
      authorization_details: {
        authorization_amount: totalPayable,
        authorization_amount_refund: false,
      },
      subscription_meta: {
        return_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree/return`,
      },
      subscription_first_charge_time: new Date(
        new Date().setFullYear(new Date().getFullYear() + 1)
      ).toISOString(),
      subscription_tags: {
        userId: String(user.userID),
        userCount: String(userCount),
        // baseAmount: String(authPrice),
        // gstAmount: String(gstAmount),
        gstType,
        // breakdown: JSON.stringify(breakdown),
        discountCode: discountCode || "",
      },
    };

    const sessionId = await createSubscription(subscriptionPayload);
    if (!sessionId) throw new Error("No session ID returned from Cashfree");

    return res.status(200).json({
      subscription_session_id: sessionId,
      basePrice: renewalPrice,
      discountedPrice: authPrice,
      gstAmount,
      gstType,
      totalPayable,
      discountInfo,
    });
  } catch (error) {
    logger.error("Error purchasing subscription:", error);
    return res.status(500).json({ message: "Failed to create subscription session." });
  }
};

export const addCredits = async (req, res) => {
  try {
    const { credits, amount } = req.body;
    const user = req.user;

    if (!credits || typeof credits !== "number" || credits <= 0) {
      return res.status(400).json({ message: "Invalid credits count." });
    }
    if (!amount || typeof amount !== "number" || amount <= 0) {
      return res.status(400).json({ message: "Invalid amount." });
    }

    // GST Calculation
    const { gstAmount, gstType, breakdown } = calculateGST(amount, user.addressState);
    const totalPayable = amount + gstAmount;

    const linkUUID = `credit_${uuidv4()}`;

    const notes = {
      purchaseType: "credits",
      creditsCount: String(credits),
      baseAmount: String(amount),
      gstAmount: String(gstAmount),
      gstType,
    };

    const linkDetails = {
      link_id: linkUUID,
      link_amount: totalPayable,
      link_currency: "INR",
      link_purpose: "Purchase extra credits",
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile || '1111111111',
        customer_name: user.userFullname || user.userName || "INVI User",
      },
      link_meta: {
        return_url: `${process.env.FRONTEND_URL}/client/dashboard/subscription`,
        notify_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree/credits/return`,
      },
      link_notify: { send_sms: true, send_email: true },
      link_auto_reminders: true,
      link_notes: notes,
    };

    const paymentLinkResponse = await createPaymentLink(linkDetails);

    return res.json({
      success: true,
      paymentLink: paymentLinkResponse.link_url,
      linkId: paymentLinkResponse.link_id,
      gstAmount,
      gstType,
      totalPayable,
    });
  } catch (error) {
    logger.error("Error in addCredits:", error);
    return res
      .status(500)
      .json({ message: "Failed to initiate credit purchase." });
  }
};

export const addUsers = async (req, res) => {
  try {
    const { count } = req.body;
    const user = req.user;



    if (!count || count < 1) {
      logger.warn("Invalid add users request", { userId: user?.userID, count });
      return res.status(400).json({ message: "Invalid user count." });
    }

    const cfg = await SystemConfig.findOne();
    const today = new Date();
    let monthsLeft =
      (user.subscriptionExpiryDate.getFullYear() - today.getFullYear()) * 12;
    monthsLeft += user.subscriptionExpiryDate.getMonth() - today.getMonth();

    const totalUser = user.maxSubUser + count;


    const baseAuthAmount = count * cfg.clientMonthlyFee * monthsLeft;
    const baseRecurringAmount = totalUser * cfg.clientMonthlyFee * 12;

    // GST Calculation
    const { gstAmount, gstType, breakdown } = calculateGST(baseAuthAmount, user.addressState);
    const { gstAmount: recurringAmountgstAmount, gstType: recurringAmountgstType, breakdown: recurringAmountBreakdown } = calculateGST(baseRecurringAmount, user.addressState);
    const totalAuthAmount = baseAuthAmount + gstAmount;
    const finalRecurringAmount = baseRecurringAmount + recurringAmountgstAmount;

    const subscriptionPayload = {
      subscription_id: `sub_${user.userID}_${Date.now()}`,
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile || '1111111111',
        customer_name: user.userFullname || user.userName || "INVI User",
      },
      plan_details: {
        plan_name: totalUser === 1 ? "Single User Plan" : "Multi User Plan",
        plan_type: "PERIODIC",
        plan_amount: finalRecurringAmount,
        plan_max_amount: finalRecurringAmount,
        plan_max_cycles: 0,
        plan_intervals: 1,
        plan_interval_type: "YEAR",
        plan_currency: "INR",
        plan_note: "Annual Subscription",
      },
      authorization_details: {
        authorization_amount: totalAuthAmount,
        authorization_amount_refund: false,
      },
      subscription_meta: {
        return_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree/return`,
      },
      subscription_first_charge_time: user.subscriptionExpiryDate.toISOString(),
      subscription_tags: {
        userId: String(user.userID),
        userCount: String(totalUser),
        // baseAmount: String(baseAuthAmount),
        // gstAmount: String(gstAmount),
        gstType,
        // breakdown: JSON.stringify(breakdown),
      },
    };

    const sessionId = await createSubscription(subscriptionPayload);

    if (!sessionId) {
      logger.error("No session ID returned from Cashfree", {
        userId: user.userID,
      });
      throw new Error("No session ID returned from Cashfree");
    }

    logger.info("Subscription session created", {
      userId: user.userID,
      sessionId,
    });
    return res.status(200).json({
      subscription_session_id: sessionId,
      recurringAmount: baseRecurringAmount,
      authAmount: baseAuthAmount,
      gstAmount,
      gstType,
      totalAuthAmount,
    });
  } catch (err) {
    logger.error("Add users error:", {
      message: err.message,
      stack: err.stack,
    });
    res.status(500).json({ message: err.message || "Error adding users." });
  }
};

export const handleCashfreeWebhook = async (req, res) => {
  try {
    if (!verifyWebhookSignature(req.headers, req.body.toString())) {
      logger.warn("Invalid webhook signature");
      return res.status(400).send("Invalid signature");
    }

    const event = JSON.parse(req.body.toString());
    const { data } = event;
    logger.info("Received webhook event", { type: event.type, data });

    switch (event.type) {
      case "SUBSCRIPTION_PAYMENT_SUCCESS":
        const subscriptionId = data?.subscription_id;

        const subscriptionData = await fetchSubscriptionDetails(subscriptionId);

        const userId = subscriptionData?.subscription_tags?.userId;

        const user = await User.findOne({ where: { userID: userId } });

        if (!user) {
          logger.warn("User not found for webhook event", { userId });
          return res.status(404).send("User not found");
        }






        const gstType = subscriptionData?.subscription_tags?.gstType || "UNKNOWN";
        const discountCode = subscriptionData?.subscription_tags?.discountCode || null;
        // const userId = subscriptionData?.subscription_tags?.userId;
        const userCount = subscriptionData?.subscription_tags?.userCount;
        const totalPrice = parseFloat(data.payment_amount) || 0;

        const { baseAmount, gstAmount, breakdown } = calculateGSTFromTotal(totalPrice, gstType)
        const authPrice = baseAmount;


        logger.info("Calculated amounts from webhook", {
          totalPrice,
          baseAmount,
          gstAmount,
          gstType,
          breakdown
        });



        const existingUserCount = user.maxSubUser;

        const newUsersCount = parseInt(userCount);
        const oldSubscriptionId = user.cashfreeSubscriptionID;
        const payment_type = data?.payment_type;

        // payment type AUTh && subIDcashfree is null && subSxpyDate should be greater than today + 3 day. 
        const threeDaysFromNow = new Date();
        threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);

        if (payment_type === "AUTH" && !user.cashfreeSubscriptionID && user.subscriptionExpiryDate && user.subscriptionExpiryDate > threeDaysFromNow) {

          user.cashfreeSubscriptionID = subscriptionId;
          await user.save();

          logger.info("Auto-renewal successfully enabled in DB for user", { userId });
          return res.status(200).send("Webhook processed for renewal setup");
        }


        console.log("old id", oldSubscriptionId);
        console.log("Subb id id", subscriptionId);

        if (oldSubscriptionId && oldSubscriptionId !== subscriptionId) {
          try {
            logger.info("Cancelling old subscription");
            await cancelSubscription(oldSubscriptionId);
            console.log("Old subscription cancelled:", oldSubscriptionId);
          } catch (err) {
            logger.error("Error cancelling old subscription:", {
              message: err.message,
            });
          }
        }

        user.maxSubUser = newUsersCount;

        if (user.maxSubUser > 1) {
          user.userType = "Multiple User";
          user.planName = "Multiple UserPlan";
        } else {
          user.userType = "Single User";
          user.planName = "Single UserPlan";
        }

        user.cashfreeSubscriptionID = subscriptionId;

        if (
          payment_type === "AUTH" &&
          (!user.subscriptionExpiryDate ||
            user.subscriptionExpiryDate < new Date())
        ) {
          user.shareCredit = newUsersCount * 10;
          const expiryDate = new Date();
          expiryDate.setFullYear(expiryDate.getFullYear() + 1); // Add 1 year
          expiryDate.setDate(expiryDate.getDate() + 2); // Add 2 days
          user.subscriptionExpiryDate = expiryDate;
        }
        else if (payment_type !== "AUTH") {
          user.shareCredit = user.shareCredit + newUsersCount * 10;
          const expiryDate = new Date();
          expiryDate.setFullYear(expiryDate.getFullYear() + 1); // Add 1 year
          expiryDate.setDate(expiryDate.getDate() + 2); // Add 2 days
          user.subscriptionExpiryDate = expiryDate;
        } else if (payment_type == "AUTH") {
          user.shareCredit =
            user.shareCredit + (newUsersCount - existingUserCount) * 10;
        }

        user.subscriptionStatus = "Active";

        if (user.partnerID == null && discountCode !== null) {
          const coupon = await DiscountCoupon.findOne({
            where: {
              couponCode: discountCode.toUpperCase().trim(),
            },
            attributes: ['creatorID', 'creatorType'],
          });

          if (coupon && coupon.creatorType === 'Partner') {
            user.partnerID= coupon.creatorID
            logger.info("Partner associated with user via discount code", { userId, partnerId: coupon.creatorID });

           }
        }

        await user.save();

        await PaymentTransaction.create({
          userID: user.userID,
          partnerID: user.partnerID || null,
          subscriptionID: subscriptionId,
          paymentType: "SUBSCRIPTION",
          amount: authPrice,                      //  discounted price (without GST)
          gstAmount,                              //  GST
          totalAmount: authPrice + gstAmount,     //  final total
          gstType,
          status: "SUCCESS",
          paymentDate: new Date(),
          notes: {
            gstBreakup: breakdown,
            discountCode,
            cashfreeAmount: parseFloat(data.payment_amount)
          },
        });


        const client = await User.findByPk(user.userID, {
          include: [{
            model: Partner,
            as: 'Partner',
            include: [{ model: Partner, as: 'ParentPartner' }]
          }]
        });
        const paymentAmount = parseFloat(data.payment_amount);

        if (client && client.Partner) {
          await calculateCommission(client.userID, paymentAmount, discountCode || null, event);
        }


        logger.info("Initial subscription webhook processed", {
          userId: user.userID,
        });
        break;

      case "SUBSCRIPTION_PAYMENT_FAILED":
        await user.update({
          cashfreeSubscriptionID: null,
          subscriptionStatus: "Failed",
        });
        break;

      case "SUBSCRIPTION_PAYMENT_CANCELLED":
        await user.update({
          cashfreeSubscriptionID: null,
          subscriptionStatus: "Cancelled",
        });
        break;

      default:
        break;
    }

    res.status(200).send("Webhook processed");
  } catch (error) {
    logger.error("Webhook error:", {
      message: error.message,
      stack: error.stack,
    });
    res.status(500).send("Internal Server Error");
  }
};

export const handleCashfreeReturn = async (req, res) => {
  try {
    res.redirect(
      `${process.env.FRONTEND_URL}/client/dashboard/subscription`
    );
  } catch (error) {
    logger.error("Error in handleCashfreeReturn:", error);
    res.redirect(
      `${process.env.FRONTEND_URL}/client/dashboard/subscription?status=error&message=ServerError`
    );
  }
};

export const handleCreditReturn = async (req, res) => {
  return new Promise((resolve) => {
    sem.take(async () => {
      const rawData = req.body;
      if (rawData.type === "PAYMENT_SUCCESS_WEBHOOK") {
        const eventData = rawData.data;
        const transaction = await db.sequelize.transaction();
        try {
          const orderTags = eventData?.order?.order_tags || {};
          const link_id = orderTags.link_id || eventData.order.order_id;

          if (!link_id) {
            sem.leave();
            return res
              .status(400)
              .json({ message: "Missing link_id in return URL." });
          }

          const existingTransaction = await PaymentTransaction.findOne({
            where: {
              subscriptionID: link_id,
              status: "SUCCESS",
            },
            lock: true,
            transaction,
          });
          if (existingTransaction) {
            await transaction.commit();
            sem.leave();
            logger.info("Transaction already processed, skipping", { link_id });
            return res
              .status(200)
              .json({ message: "Transaction already processed." });
          }

          if (eventData.payment.payment_status !== "SUCCESS") {
            await transaction.commit();
            sem.leave();
            return res.status(400).json({ message: "Payment not successful." });
          }

          const creditsCount = parseInt(orderTags.creditsCount || 0);

          const user = await User.findOne({
            where: { userEmail: eventData.customer_details.customer_email },
            transaction,
          });

          if (!user) {
            await transaction.commit();
            sem.leave();
            return res.status(404).json({ message: "User not found." });
          }

          const totalAmount = parseFloat(eventData.payment.payment_amount);
          const baseAmount = parseFloat(orderTags.baseAmount)
          const gstAmount = parseFloat(orderTags.gstAmount)
          const gstType = orderTags.gstType;

          logger.info("4.Current user credits", {
            userId: user.userID,
            shareCredit: user.shareCredit,
            creditsCount,
          });

          await user.update(
            { shareCredit: user.shareCredit + creditsCount },
            { transaction }
          );

          const notes = {
            purchaseType: "credits",
            creditsCount,
            baseAmount,
            gstAmount,
            totalAmount,
            gstType,
          };

          await PaymentTransaction.create(
            {
              userID: user.userID,
              partnerID: user.partnerID || null,
              subscriptionID: link_id,
              amount: baseAmount,
              gstAmount,
              totalAmount,
              gstType,
              status: "SUCCESS",
              paymentType: "CREDITS",
              paymentDate: new Date(),
              notes,
            },
            { transaction }
          );

          await transaction.commit();

          logger.info(
            `5.Credits added: ${creditsCount} to user ${user.userID}`
          );
          sem.leave();
          return res.status(200).json({ message: "Success" });
        } catch (error) {
          await transaction.rollback();
          logger.error("Error in handleCreditReturn", error);
          sem.leave();
          return res
            .status(500)
            .json({ message: "Failed to process credit return." });
        }
      } else {
        sem.leave();
        return res.status(200).json({ message: "Skipping webhook type" });
      }
    });
  });
};


export const disableAutoRenewal = async (req, res) => {
  try {
    const user = req.user;
    const subscriptionId = user.cashfreeSubscriptionID;

    if (!subscriptionId) {
      return res.status(400).json({ message: "Auto-renewal is not currently active." });
    }

    await cancelSubscription(subscriptionId);

    user.cashfreeSubscriptionID = null;
    await user.save();

    logger.info("Auto-renewal disabled for user", { userId: user.userID, subscriptionId });
    return res.status(200).json({ success: true, message: "Auto-renewal has been successfully disabled." });

  } catch (error) {
    logger.error("Failed to disable auto-renewal:", {
      message: error.message,
      stack: error.stack,
      userId: req.user?.userID,
    });
    return res.status(500).json({ message: "Could not disable auto-renewal. Please contact support." });
  }
};

export const enableAutoRenewal = async (req, res) => {
  try {
    const user = req.user;

    if (user.cashfreeSubscriptionID) {
      return res.status(400).json({ message: "Auto-renewal is already active." });
    }

    if (!user.subscriptionExpiryDate || user.subscriptionExpiryDate < new Date()) {
      return res.status(400).json({ message: "No active subscription found. Please purchase a new plan." });
    }

    const cfg = await SystemConfig.findOne();
    if (!cfg) throw new Error("System configuration not found");

    let baseRecurringAmount = 0;
    if (user.maxSubUser && user.maxSubUser > 1 &&  user.userType === 'Multiple User') {
      baseRecurringAmount = user.maxSubUser * cfg.clientMonthlyFee * 12;
    }
    else {
      baseRecurringAmount = cfg.clientAnnualFee*12;
    }
    if (baseRecurringAmount < 1) {
      throw new Error("Invalid baseRecurringAmount. It must be at least 1.");
    }

    const { gstAmount, gstType } = calculateGST(baseRecurringAmount, user.addressState);
    const finalRecurringAmount = baseRecurringAmount + gstAmount;

    if (finalRecurringAmount < 1) {
      throw new Error("Invalid finalRecurringAmount. It must be at least 1.");
    }


    const firstChargeDate = new Date(user.subscriptionExpiryDate);
    firstChargeDate.setDate(firstChargeDate.getDate() - 2)

    const subscriptionPayload = {
      subscription_id: `sub_${user.userID}_${Date.now()}`,
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile || '1111111111',
        customer_name: user.userFullname || user.userName || "INVI User",
      },
      plan_details: {
        plan_name: user.maxSubUser === 1 ? "Single User Plan" : "Multi User Plan",
        plan_type: "PERIODIC",
        plan_amount: Math.max(1, Math.round(finalRecurringAmount)),
        plan_max_amount: Math.max(1, Math.round(finalRecurringAmount)),
        plan_max_cycles: 0,
        plan_intervals: 1,
        plan_interval_type: "YEAR",
        plan_currency: "INR",
        plan_note: "Annual Subscription Renewal",
      },
      subscription_meta: {
        return_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree/return`,
      },
      subscription_first_charge_time: firstChargeDate.toISOString(),
      subscription_tags: {
        userId: String(user.userID),
        userCount: String(user.maxSubUser),
        gstType,
        type: 'AUTH',
        autoRenewal: "true",
      },
    };

    logger.info("Auto-renewal plan details", {
      userId: user.userID,
      maxSubUser: user.maxSubUser,
      monthlyFee: cfg.clientMonthlyFee,
      baseRecurringAmount,
      gstAmount,
      finalRecurringAmount,
    });


    const sessionId = await createSubscription(subscriptionPayload);
    if (!sessionId) {
      throw new Error("No session ID returned from Cashfree for renewal setup.");
    }

    return res.status(200).json({ subscription_session_id: sessionId });

  } catch (error) {
    logger.error("Failed to enable auto-renewal:", {
      message: error.message,
      stack: error.stack,
      userId: req.user?.userID,
    });
    return res.status(500).json({ message: "Could not enable auto-renewal. Please try again." });
  }
};