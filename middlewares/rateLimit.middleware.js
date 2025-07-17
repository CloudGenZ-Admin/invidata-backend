import rateLimit from 'express-rate-limit';

export const loginRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 50,
  message: 'Too many login attempts, try again later.'
});
