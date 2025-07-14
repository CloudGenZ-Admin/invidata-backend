import rateLimit from 'express-rate-limit';

export const loginRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 mins
  max: 5,
  message: 'Too many login attempts. Please try again after 10 minutes.',
  standardHeaders: true,
  legacyHeaders: false,
});
