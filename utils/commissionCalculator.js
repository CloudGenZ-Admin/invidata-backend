export const COMMISSION_RATES = {
  Silver: { first: 30, subsequent: 10, tenureYears: 2 },
  Gold: { first: 40, subsequent: 20, tenureYears: 3 },
  Platinum: { first: 50, subsequent: 30, tenureYears: 5 },

  SubDistributor: {
    Silver: { first: 30, subsequent: 10, tenureYears: 2 },
    Gold: { first: 40, subsequent: 20, tenureYears: 3 },
    Platinum: { first: 50, subsequent: 30, tenureYears: 5 }
  },

  ParentPartner: {
    Silver: { first: 0, subsequent: 0, tenureYears: 2 },
    Gold: { first: 5, subsequent: 5, tenureYears: 3 },
    Platinum: { first: 10, subsequent: 10, tenureYears: 5 }
  }
};


export const isPartnerSubscriptionActive = (partner) => {
  if (!partner?.subscriptionExpiryDate) return false;
  return new Date(partner.subscriptionExpiryDate) > new Date();
};


export const isWithinTenure = (partner, paymentNumber) => {
  if (!partner?.tier) return true;

  const tenureYears = COMMISSION_RATES[partner.tier]?.tenureYears || 0;
  if (tenureYears === 0) return true;

  return paymentNumber <= tenureYears; 
};

export const calculateCommissionData = (
  paymentAmount,
  paymentNumber,
  directPartner,
  parentPartner = null
) => {
  const isFirstPayment = paymentNumber === 1;
  const invoiceType = isFirstPayment ? "First" : "Subsequent";
  const commissions = [];

  if (!isPartnerSubscriptionActive(directPartner)) {
    return { commissions: [], message: "Direct partner subscription inactive" };
  }
  if (!isWithinTenure(directPartner, paymentNumber)) {
    return {
      commissions: [],
      message: `Direct partner tenure expired for ${directPartner.tier}`
    };
  }

  if (parentPartner) {
    const subRates = COMMISSION_RATES.SubDistributor[directPartner.tier];
    if (!subRates) {
      return { commissions: [], message: "Invalid sub-distributor tier" };
    }

    const subRate = isFirstPayment ? subRates.first : subRates.subsequent;
    commissions.push({
      partnerID: directPartner.partnerID,
      percentage: subRate,
      amount: (paymentAmount * subRate) / 100,
      invoiceType,
      originalAmount: paymentAmount,
      status: "Pending"
    });

    if (
      isPartnerSubscriptionActive(parentPartner) &&
      isWithinTenure(parentPartner, paymentNumber)
    ) {
      const parentRates = COMMISSION_RATES.ParentPartner[parentPartner.tier];
      const parentRate = isFirstPayment
        ? parentRates.first
        : parentRates.subsequent;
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
  } else {
    const directRates = COMMISSION_RATES[directPartner.tier];
    if (!directRates) {
      return { commissions: [], message: "Invalid partner tier" };
    }

    const directRate = isFirstPayment
      ? directRates.first
      : directRates.subsequent;
    commissions.push({
      partnerID: directPartner.partnerID,
      percentage: directRate,
      amount: (paymentAmount * directRate) / 100,
      invoiceType,
      originalAmount: paymentAmount,
      status: "Pending"
    });
  }

  return {
    commissions,
    message: `${commissions.length} commission(s) calculated successfully`
  };
};



export const validatePartnerTier = (tier) => {
  return Object.keys(COMMISSION_RATES).includes(tier);
};

export const getCommissionRate = (tier, isFirstPayment, isParentPartner = false) => {
  const rateSource = isParentPartner ? COMMISSION_RATES.ParentPartner : COMMISSION_RATES;
  const rates = rateSource[tier];
  if (!rates) return 0;
  return isFirstPayment ? rates.first : rates.subsequent;
};
