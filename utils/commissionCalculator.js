const COMMISSION_RATES = {
  Silver: {
    first: 30, 
    subsequent: 10 
  },
  Gold: {
    first: 40,
    subsequent: 20 
  },
  Platinum: {
    first: 50, 
    subsequent: 30 
  },
  SubDistributor: {
    Silver: {
      first: 30, 
      subsequent: 10
    },
    Gold: {
      first: 40, 
      subsequent: 20
    },
    Platinum: {
      first: 50, 
      subsequent: 30
    }
  },
  ParentPartner: {
    Silver: { first: 0, subsequent: 0 },    
    Gold: { first: 5, subsequent: 5 },      
    Platinum: { first: 10, subsequent: 10 } 
  }
};

export const isPartnerSubscriptionActive = (partner) => {
  if (!partner.subscriptionExpiryDate) return false;
  return new Date(partner.subscriptionExpiryDate) > new Date();
};

export const getCommissionRates = () => {
  return COMMISSION_RATES;
};

export const calculateCommissionData = (paymentAmount, paymentFrequency, directPartner, parentPartner = null) => {
  const isFirstPayment = paymentFrequency === 1;
  const invoiceType = isFirstPayment ? 'First' : 'Subsequent';
  const commissions = [];


  if (paymentFrequency > 2) {
    return { 
      commissions: [], 
      message: `No commission for payment #${paymentFrequency}. Commissions only given for first 2 payments.` 
    };
  }

  if (!isPartnerSubscriptionActive(directPartner)) {
    return { 
      commissions: [], 
      message: 'Partner subscription is not active, no commission generated' 
    };
  }

  if (parentPartner) {
    // Sub-distributor scenario
    const subDistributorTier = directPartner.tier;
    const rates = COMMISSION_RATES[subDistributorTier];
    
    if (!rates) {
      return { commissions: [], message: 'Invalid sub-distributor tier' };
    }
    
    const subDistributorRate = isFirstPayment ? rates.first : rates.subsequent;
    const subDistributorAmount = (paymentAmount * subDistributorRate) / 100;
    
    commissions.push({
      partnerID: directPartner.partnerID,
      percentage: subDistributorRate,
      amount: subDistributorAmount,
      invoiceType,
      originalAmount: paymentAmount,
      status: 'Pending'
    });
    
    if (isPartnerSubscriptionActive(parentPartner)) {
      const parentTier = parentPartner.tier;
      const parentRates = COMMISSION_RATES.ParentPartner[parentTier];
      const parentRate = isFirstPayment ? parentRates.first : parentRates.subsequent;
      
      // Only create parent commission if rate > 0 (Silver parents get 0%)
      if (parentRate > 0) {
        const parentAmount = (paymentAmount * parentRate) / 100;
        
        commissions.push({
          partnerID: parentPartner.partnerID,
          percentage: parentRate,
          amount: parentAmount,
          invoiceType,
          originalAmount: paymentAmount,
          status: 'Pending'
        });
      }
    }
  } else {
    // Direct partner scenario
    const partnerTier = directPartner.tier;
    const rates = COMMISSION_RATES[partnerTier];
    
    if (!rates) {
      return { commissions: [], message: 'Invalid partner tier' };
    }
    
    const commissionRate = isFirstPayment ? rates.first : rates.subsequent;
    const commissionAmount = (paymentAmount * commissionRate) / 100;
    
    commissions.push({
      partnerID: directPartner.partnerID,
      percentage: commissionRate,
      amount: commissionAmount,
      invoiceType,
      originalAmount: paymentAmount,
      status: 'Pending'
    });
  }
  
  return { 
    commissions, 
    message: `${commissions.length} commission(s) calculated successfully` 
  };
};

export const validatePartnerTier = (tier) => {
  return COMMISSION_RATES.hasOwnProperty(tier);
};

export const getCommissionRate = (tier, isFirstPayment, isParentPartner = false) => {
  const rateSource = isParentPartner ? COMMISSION_RATES.ParentPartner : COMMISSION_RATES;
  const rates = rateSource[tier];
  
  if (!rates) return 0;
  
  return isFirstPayment ? rates.first : rates.subsequent;
};