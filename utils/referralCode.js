import ShortUniqueId from 'short-uuid';

export const generateReferralCode = () => {
  const generator = new ShortUniqueId({ length: 8 });
  return generator().toUpperCase(); // e.g., '8CHQK29Z'
};
