import db from '../models/index.js';
import logger from './logger.js';

export const getSystemConfig = async () => {
  logger.info("[getSystemConfig] Fetching system config from DB");
  const config = await db.SystemConfig.findOne();
  if (!config) {
    logger.error("[getSystemConfig] SystemConfig not found");
    throw new Error("SystemConfig not found");
  }
  logger.info("[getSystemConfig] SystemConfig fetched successfully");
  return config;
};

export const isPartnerSubscriptionActive = (partner) => {
  if (!partner?.subscriptionExpiryDate) {
    logger.warn("[isPartnerSubscriptionActive] Partner subscription date missing", { partner });
    return false;
  }
  const active = new Date(partner.subscriptionExpiryDate) > new Date();
  logger.info(`[isPartnerSubscriptionActive] Partner ${partner.partnerID} active: ${active}`);
  return active;
};

export const isWithinTenure = (tenureYears, paymentNumber) => {
  if (!tenureYears || tenureYears === 0) {
    logger.info("[isWithinTenure] Tenure unlimited, returning true");
    return true;
  }
  const within = paymentNumber <= tenureYears;
  logger.info(`[isWithinTenure] Payment ${paymentNumber} within tenure ${tenureYears}: ${within}`);
  return within;
};

// Main commission calculation
export const calculateCommissionData = async (
  paymentAmount,
  paymentNumber,
  directPartner,
  parentPartner = null
) => {
  try {
    logger.info("[calculateCommissionData] Starting commission calculation", {
      paymentAmount,
      paymentNumber,
      directPartnerID: directPartner?.partnerID,
      parentPartnerID: parentPartner?.partnerID
    });

    const isFirstPayment = paymentNumber === 1;
    const invoiceType = isFirstPayment ? "First" : "Subsequent";

    const config = await getSystemConfig();
    const partnerPlans = config.partnerPlans || {};
    const commissions = [];

    // --- Direct partner ---
    if (!directPartner || !isPartnerSubscriptionActive(directPartner)) {
      logger.warn("[calculateCommissionData] Direct partner inactive or missing", { directPartner });
      return { commissions: [], message: "Direct partner subscription inactive" };
    }

    const directPlan = partnerPlans[directPartner.tier];
    if (!directPlan) {
      logger.warn("[calculateCommissionData] Invalid direct partner tier", { tier: directPartner.tier });
      return { commissions: [], message: "Invalid direct partner tier" };
    }

    if (!isWithinTenure(directPlan.tenureYears, paymentNumber)) {
      logger.warn("[calculateCommissionData] Direct partner tenure expired", { tier: directPartner.tier, paymentNumber });
      return { commissions: [], message: "Direct partner tenure expired for ${directPartner.tier}" };
    }

    const directRate = directPlan.directCommission || 0;
    const directAmount = (paymentAmount * (isFirstPayment ? directRate : (directPlan.repeatCommission || 0))) / 100;
    commissions.push({
      partnerID: directPartner.partnerID,
      percentage: isFirstPayment ? directRate : (directPlan.repeatCommission || 0),
      amount: directAmount,
      invoiceType,
      originalAmount: paymentAmount,
      status: "Pending"
    });
    logger.info("[calculateCommissionData] Direct partner commission calculated", { partnerID: directPartner.partnerID, amount: directAmount });

    // --- Parent partner ---
    if (parentPartner && isPartnerSubscriptionActive(parentPartner)) {
      const parentPlan = partnerPlans[parentPartner.tier];
      if (parentPlan && isWithinTenure(parentPlan.tenureYears, paymentNumber)) {
        const parentRate = parentPlan.subCommission || 0;
        if (parentRate > 0) {
          const parentAmount = (paymentAmount * parentRate) / 100;
          commissions.push({
            partnerID: parentPartner.partnerID,
            percentage: parentRate,
            amount: parentAmount,
            invoiceType,
            originalAmount: paymentAmount,
            status: "Pending"
          });
          logger.info("[calculateCommissionData] Parent partner commission calculated", { partnerID: parentPartner.partnerID, amount: parentAmount });
        } else {
          logger.info("[calculateCommissionData] Parent partner commission rate is 0", { partnerID: parentPartner.partnerID });
        }
      } else {
        logger.info("[calculateCommissionData] Parent partner tenure expired or plan missing", { partnerID: parentPartner.partnerID });
      }
    }

    logger.info("[calculateCommissionData] Commission calculation completed", { totalCommissions: commissions.length });
    return { commissions, message: "${commissions.length} commission(s) calculated successfully" };

  } catch (err) {
    logger.error("[calculateCommissionData] Error calculating commission", { error: err });
    return { commissions: [], message: "Error calculating commission" };
  }
};