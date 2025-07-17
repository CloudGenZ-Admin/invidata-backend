export const ensureAuthenticated = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }
  // OTP check
  if (req.user.userEmailOTPVerified === 'No') {
    return res.status(403).json({ success: false, message: 'Email OTP not verified' });
  }
  next();
};
