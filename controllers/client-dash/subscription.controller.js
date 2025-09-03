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

const sem = semaphore(1);

const calculateGST = (amount, state) => {
  if (state?.toLowerCase() === "maharashtra") {
    const cgst = (amount * 9) / 100;
    const sgst = (amount * 9) / 100;
    return {
      gstAmount: cgst + sgst,
      gstType: "CGST+SGST",
      breakdown: { cgst, sgst }
    };
  } else {
    const igst = (amount * 18) / 100;
    return {
      gstAmount: igst,
      gstType: "IGST",
      breakdown: { igst }
    };
  }
};


const getDiscountDetails = async (basePrice, discountCode) => {
  if (!discountCode)
    return {
      finalPrice: basePrice,
      discountApplied: false,
      message: "No coupon provided.",
    };

  const coupon = await DiscountCoupon.findOne({
    where: {
      couponCode: discountCode.toUpperCase().trim(),
      isActive: true,
      expiryDate: { [Op.gt]: new Date() },
      applicableTo: { [Op.in]: ["Client", "Both"] },
    },
  });

  if (!coupon)
    return {
      finalPrice: basePrice,
      discountApplied: false,
      message: "Invalid or expired coupon.",
    };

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
      ? cfg.clientAnnualFee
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
      logger.warn("Invalid purchase subscription request", {
        userId: user?.userID,
        userCount,
      });
      return res.status(400).json({ message: "User count must be positive." });
    }

    const { authPrice, renewalPrice, discountInfo } = await calculatePrice(
      userCount,
      discountCode
    );

    const { gstAmount, gstType, breakdown } = calculateGST(authPrice, user.addressState);

    const totalPayable = authPrice + gstAmount;

    if (discountCode && !discountInfo.discountApplied) {
      return res.status(400).json({ message: discountInfo.message });
    }



    const subscriptionPayload = {
      subscription_id: `sub_${user.userID}_${Date.now()}`,
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
        customer_name: user.userFullname || user.userName || "INVI User",
      },
      plan_details: {
        plan_name: userCount === 1 ? "Single User Plan" : "Multi User Plan",
        plan_type: "PERIODIC",
        plan_amount: totalPayable,
        plan_max_amount: totalPayable,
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
        return_url: `${process.env.FRONTEND_URL}/client/dashboard/subscription`,
      },
      subscription_first_charge_time: new Date(
        new Date().setFullYear(new Date().getFullYear() + 1)
      ).toISOString(),
      subscription_tags: {
        userId: String(user.userID),
        userCount: String(userCount),
        baseAmount: String(authPrice),
        gstAmount: String(gstAmount),
        gstType,
        breakdown: JSON.stringify(breakdown),
        discountCode: discountCode || "",
      },
    };

    const sessionId = await createSubscription(subscriptionPayload);

    if (!sessionId) {
      logger.error("No session ID returned from Cashfree", {
        userId: user.userID,
      });
      throw new Error("No session ID returned from Cashfree");
    }

    // await user.update({
    //   cashfreeSubscriptionID: sessionId,
    // });

    logger.info("Subscription session created", {
      userId: user.userID,
      sessionId,
    });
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
    logger.error("Error purchasing subscription:", {
      message: error.message,
      stack: error.stack,
    });
    return res
      .status(500)
      .json({ message: "Failed to create subscription session." });
  }
};
export const addCredits = async (req, res) => {
  try {
    const { credits, amount } = req.body;
    const user = req.user;
    logger.info("1.Add credits request", {
      userId: user?.userID,
      credits,
      amount,
    });

    // Validate both credits and amount
    if (!credits || typeof credits !== "number" || credits <= 0) {
      logger.warn("Invalid credits count", { userId: user?.userID, credits });
      return res.status(400).json({ message: "Invalid credits count." });
    }

    if (!amount || typeof amount !== "number" || amount <= 0) {
      logger.warn("Invalid amount", { userId: user?.userID, amount });
      return res.status(400).json({ message: "Invalid amount." });
    }

    const linkUUID = `credit_${uuidv4()}`;

    const linkDetails = {
      link_id: linkUUID,
      link_amount: amount,
      link_currency: "INR",
      link_purpose: "Purchase extra credits",
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
        customer_name: user.userFullname || user.userName || "INVI User",
      },
      link_meta: {
        return_url: `${process.env.FRONTEND_URL}/client/dashboard/subscription`,
        notify_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree/credits/return`,
      },
      link_notify: { send_sms: true, send_email: true },
      link_auto_reminders: true,
      link_notes: {
        purchaseType: "credits",
        creditsCount: String(credits),
        creditsAmount: String(amount),
      },
    };

    const paymentLinkResponse = await createPaymentLink(linkDetails);

    logger.info(
      `Payment link created for user ${user?.userID} amount ${amount}`
    );

    return res.json({
      success: true,
      paymentLink: paymentLinkResponse.link_url,
      linkId: paymentLinkResponse.link_id,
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

    // if (user.maxSubUser + count > 9) {
    //   return res.status(400).json({
    //     message: `Cannot add more than 9 sub-users. You can add ${
    //       9 - user.maxSubUser
    //     } more.`,
    //   });
    // }

    const cfg = await SystemConfig.findOne();
    const today = new Date();
    let monthsLeft =
      (user.subscriptionExpiryDate.getFullYear() - today.getFullYear()) * 12;
    monthsLeft += user.subscriptionExpiryDate.getMonth() - today.getMonth();
    const totalUser = user.maxSubUser + count;

    const authAmount = count * cfg.clientMonthlyFee * monthsLeft;
    const recurringAmount = totalUser * cfg.clientMonthlyFee * 12;

    const subscriptionPayload = {
      subscription_id: `sub_${user.userID}_${Date.now()}`,
      customer_details: {
        customer_id: String(user.userID),
        customer_email: user.userEmail,
        customer_phone: user.userMobile,
        customer_name: user.userFullname || user.userName || "INVI User",
      },
      plan_details: {
        plan_name: totalUser === 1 ? "Single User Plan" : "Multi User Plan",
        plan_type: "PERIODIC",
        plan_amount: recurringAmount,
        plan_max_amount: recurringAmount,
        plan_max_cycles: 0,
        plan_intervals: 1,
        plan_interval_type: "YEAR",
        plan_currency: "INR",
        plan_note: "Annual Subscription",
      },
      authorization_details: {
        authorization_amount: authAmount,
        authorization_amount_refund: false,
      },
      subscription_meta: {
        return_url: `${process.env.BACKEND_URL}/api/webhooks/cashfree/return`,
      },
      subscription_first_charge_time: user.subscriptionExpiryDate.toISOString(),
      subscription_tags: {
        userId: String(user.userID),
        userCount: String(totalUser),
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
      recurringAmount,
      authAmount,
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

    // const purchaseType =
    //   data?.subscription?.tags?.purchaseType || data?.order?.tags?.purchaseType;
    // const userId =
    //   data?.subscription_details?.subscription_tags?.userId || data?.order?.tags?.userID;

    const subscriptionId = data?.subscription_id;

    const subscriptionData = await fetchSubscriptionDetails(subscriptionId);
    console.log("fetched subscription data", subscriptionData);
    const baseAmount = parseFloat(
      subscriptionData?.subscription_tags?.baseAmount || 0
    );
    const gstAmount = parseFloat(
      subscriptionData?.subscription_tags?.gstAmount || 0
    );
    const gstType = subscriptionData?.subscription_tags?.gstType || "UNKNOWN";
    const discountCode =
      subscriptionData?.subscription_tags?.discountCode || null;
    const breakdown = subscriptionData?.subscription_tags?.breakdown

    const totalAmount = parseFloat(data.payment_amount);


    const userId = subscriptionData?.subscription_tags?.userId;
    const userCount = subscriptionData?.subscription_tags?.userCount;
    const authPrice = parseFloat(subscriptionData?.subscription_tags?.baseAmount) || 0;

    const user = await User.findOne({ where: { userID: userId } });
    if (!user) {
      logger.warn("User not found for webhook event", { userId });
      return res.status(404).send("User not found");
    }

    switch (event.type) {
      case "SUBSCRIPTION_PAYMENT_SUCCESS":
        const newUsersCount = parseInt(userCount);
        const oldSubscriptionId = user.cashfreeSubscriptionID;
        const payment_type = data?.payment_type;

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
          user.subscriptionExpiryDate = new Date(
            new Date().setFullYear(new Date().getFullYear() + 1)
          );
        } else if (payment_type !== "AUTH") {
          user.subscriptionExpiryDate = new Date(
            new Date().setFullYear(new Date().getFullYear() + 1)
          );
        }

        user.subscriptionStatus = "Active";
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


        if (user.partnerID) {
          const amount = data.payment_amount;
          await calculateCommission(
            user.userID,
            amount,
            discountCode || null
          );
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

      // case "ORDER_PAYMENT_SUCCESS":
      //   if (purchaseType === "credits") {
      //     const creditsAmount = parseInt(data.order.tags.creditsAmount, 10);
      //     const currentCredits = user.shareCredit - user.usedCredit;
      //     const finalCredits = Math.min(currentCredits + creditsAmount, 10);
      //     user.shareCredit = Math.min(user.shareCredit + creditsAmount, user.usedCredit + 10);
      //     await user.save();
      //     logger.info("Credits webhook processed", {
      //       userId: user.userID,
      //       creditsAmount: finalCredits,
      //     });
      //   }
      //   break;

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
          const link_id = eventData.order.order_tags.link_id;
          if (!link_id) {
            sem.leave();
            return res
              .status(400)
              .json({ message: "Missing link_id in return URL." });
          }

          // Check if this transaction was already processed with row-level locking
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
          const creditsCount = parseInt(
            eventData.order.order_tags.creditsCount
          );

          const user = await User.findOne({
            where: { userEmail: eventData.customer_details.customer_email },
            transaction,
          });

          if (!user) {
            await transaction.commit();
            sem.leave();
            return res.status(404).json({ message: "User not found." });
          }

          logger.info("4.CUrrent user credits", {
            userId: user.userID,
            shreCredit: user.shareCredit,
            creditsCount,
          });
          // Update user credits within transaction
          await user.update(
            { shareCredit: user.shareCredit + creditsCount },
            { transaction }
          );
          // Create payment transaction record
          await PaymentTransaction.create(
            {
              userID: user.userID,
              partnerID: user.partnerID || null,
              subscriptionID: link_id, // Use link_id as unique identifier
              amount: parseFloat(eventData.payment.payment_amount),
              status: "SUCCESS",
              paymentType: "CREDITS",
              paymentDate: new Date(),
            },
            { transaction }
          );
          // Commit the transaction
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