export const COMMISSION_RATES = {
    1: {
        firstInvoice: 0.30,
        renewal: 0.10
    }, 
    2: { firstInvoice: 0.40, renewal: 0.20 },
    3: { firstInvoice: 0.50, renewal: 0.30 }
};
export const SUB_DISTRIBUTOR_COMMISSION_RATES = {
    2: 0.05,
    3: 0.10
};
export const BONUS_THRESHOLDS = [{
    tier: 1, sales: 500000,
    bonus: 5000
}, { tier: 1, sales: 1000000, bonus: 10000 },
{ tier: 1, sales: 2500000, bonus: 15000 },
{ tier: 1, sales: 5000000, bonus: 25000 },
{ tier: 2, sales: 500000, bonus: 25000 },
{ tier: 2, sales: 1000000, bonus: 50000 },
{ tier: 2, sales: 2500000, bonus: 100000 },

{ tier: 2, sales: 5000000, bonus: 200000 },
{ tier: 3, sales: 500000, bonus: 100000 },
{ tier: 3, sales: 1000000, bonus: 200000 },
{ tier: 3, sales: 2500000, bonus: 300000 },
{ tier: 3, sales: 5000000, bonus: 500000 },];