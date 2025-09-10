import db from '../models/index.js';

export const getSystemConfig = async () => {
  const config = await db.SystemConfig.findOne();
  if (!config) throw new Error("SystemConfig not found");
  return config;
};


export const isPartnerSubscriptionActive = (partner) => {
  if (!partner?.subscriptionExpiryDate) return false;
  return new Date(partner.subscriptionExpiryDate) > new Date();
};


export const isWithinTenure = (tenureYears, paymentNumber) => {
  if (!tenureYears || tenureYears === 0) return true;
  return paymentNumber <= tenureYears;
};

// Main commission calculation
export const calculateCommissionData = async (
  paymentAmount,
  paymentNumber,
  directPartner,
  parentPartner = null
) => {
  const isFirstPayment = paymentNumber === 1;
  const invoiceType = isFirstPayment ? "First" : "Subsequent";

  const config = await getSystemConfig();
  const partnerPlans = config.partnerPlans;

  const commissions = [];

  // --- Direct partner ---
  if (!isPartnerSubscriptionActive(directPartner)) {
    return { commissions: [], message: "Direct partner subscription inactive" };
  }

  const directPlan = partnerPlans[directPartner.tier];
  if (!directPlan) {
    return { commissions: [], message: "Invalid direct partner tier" };
  }

  if (!isWithinTenure(directPlan.tenureYears, paymentNumber)) {
    return { commissions: [], message: `Direct partner tenure expired for ${directPartner.tier}` };
  }

  const directRate = isFirstPayment ? directPlan.directCommission : directPlan.repeatCommission;
  commissions.push({
    partnerID: directPartner.partnerID,
    percentage: directRate,
    amount: (paymentAmount * directRate) / 100,
    invoiceType,
    originalAmount: paymentAmount,
    status: "Pending"
  });

  // --- Parent partner ---
  if (parentPartner && isPartnerSubscriptionActive(parentPartner)) {
    const parentPlan = partnerPlans[parentPartner.tier];
    if (parentPlan && isWithinTenure(parentPlan.tenureYears, paymentNumber)) {
      const parentRate = isFirstPayment ? parentPlan.subCommission : parentPlan.subCommission;
      if (parentRate > 0) {
        commissions.push({
          partnerID: parentPartner.partnerID,
          percentage: parentRate,
          amount: (paymentAmount * parentRate) / 100,
          invoiceType,
          originalAmount: paymentAmount,
          status: "Pending"
        });
      }
    }
  }

  return {
    commissions,
    message: `${commissions.length} commission(s) calculated successfully`
  };
};


export const validatePartnerTier = async (tier) => {
  const config = await getSystemConfig();
  return Object.keys(config.partnerPlans).includes(tier);
};


export const getCommissionRate = async (tier, isFirstPayment, isParentPartner = false) => {
  const config = await getSystemConfig();
  const rates = config.partnerPlans[tier];
  if (!rates) return 0;
  return isFirstPayment
    ? isParentPartner
      ? rates.subCommission
      : rates.directCommission
    : isParentPartner
    ? rates.subCommission
    : rates.repeatCommission;
};
