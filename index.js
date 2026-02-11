import './config/env.js'; 
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import db from './models/index.js';
import logger from './utils/logger.js';

import './jobs/subscriptionExpiryJob.js';
import './jobs/cleanupCron.js'; 

import authRoutes from './routes/auth.routes.js';

import partnerRoutes from './routes/partner/partner.routes.js';
import adminRoutes from './routes/admin/superAdmin.routes.js';

import contactRoutes from './routes/contact/contact.routes.js'; 

import dashboardRoutes from './routes/client-dash/dashboard.routes.js';
import downloadRoutes from './routes/client-dash/download.routes.js';

import partnerDashRoutes from './routes/partner-dash/partnerdash.routes.js';

import partnerPayoutRoutes from './routes/partner-dash/partnerpayout.routes.js';

import partnerManagementRoutes from './routes/admin/partner.management.routes.js';

import clientManagementRoutes from './routes/admin/client.management.routes.js'

import systemConfigRoutes from "./routes/admin/systemconfig.routes.js"

import adminPayoutRoutes from './routes/admin/adminpayout.routes.js';

import webhookRoutes from './routes/webhook.routes.js';
import softwareProductRoutes from './routes/softwareproduct/softwareauth.routes.js'



const app = express();

app.use(helmet());


app.use('/api/webhooks', cors({
  origin: '*', // Allow all origins for webhooks
  credentials: false
}));


app.use('/api/webhooks', webhookRoutes);

const allowedOrigins = [
  'http://localhost:5173', // React dev environment
  'http://31.97.207.35',
  'https://dev1.invidata.tech',
  'https://sandbox.cashfree.com', // Cashfree sandbox
  'https://api.cashfree.com', // Cashfree production
  'https://payments.cashfree.com',
  'http://31.97.232.211',  // Cashfree payments
  'http://31.97.232.211:8080',
  'https://invidata.tech', // Cashfree payments
  'https://www.invidata.tech' // Cashfree payments
  // 'https://your-production-domain.com' // Add your production frontend domain here
];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (like server-to-server calls, webhooks)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('This origin is not allowed by CORS'));
    }
  },
  credentials: true,
};

app.use(cors(corsOptions));

app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf.toString();
  },
  limit: '10kb'
}));

app.use(express.urlencoded({ extended: true, limit: '10kb' }));

app.get('/api', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Invidata Backend API is healthy and running!'
  });
});

// API Routes for Authentication
app.use('/api/auth', authRoutes);

app.use('/api/partners', partnerRoutes);
app.use('/api/superadmin', adminRoutes);
app.use('/api/contact', contactRoutes);

// API Routes for Client Dashboard
app.use('/api/dashboard', dashboardRoutes);

// API Routes for Protected Downloads (requires active subscription)
app.use('/api/download', downloadRoutes);

// API Routes for Partner Dashboard
app.use('/api/partner-dash', partnerDashRoutes);

// API Routes for Partner Payout
app.use('/api/partner-dash/payouts', partnerPayoutRoutes);

// API Routes for Partner Management in Admin Panel
app.use('/api/partner-management', partnerManagementRoutes);

// API Routes for Client Management in Admin Panel
app.use('/api/client-management', clientManagementRoutes);

// API Routes for System Configuration in Admin Panel
app.use('/api/system-config', systemConfigRoutes);

// API Routes for Admin Payout Management
app.use('/api/admin', adminPayoutRoutes);

// API Routes for Software Products

// API Routes for SoftwareProduct
app.use('/api/software',softwareProductRoutes)





app.use((req, res, next) => {
  const error = new Error(`Route Not Found - ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
});

// Global Error Handler to catch all errors
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  
  const message = (process.env.NODE_ENV === 'production' && statusCode === 500)
    ? 'An unexpected error occurred on the server.'
    : err.message;
  
  logger.error(err.stack);
  
  res.status(statusCode).json({
    status: 'error',
    message: message
  });
});

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Invidata Backend Running '
  });
});

const startServer = async () => {
  try {
    logger.info("Attempting to authenticate database connection...");
    await db.sequelize.authenticate();
    logger.info("Database connection has been established successfully.");

    await db.sequelize.sync({ alter: false });
    logger.info("Database schema synced (tables altered to match models).");

    const PORT = process.env.PORT || 3001;
    app.listen(PORT, () => {
      logger.info(`Server is running on port ${PORT} in ${process.env.NODE_ENV} mode.`);
    });

  } catch (err) {
    logger.error("Unable to start server or connect to the database:", err);
    process.exit(1); 
  }
};

startServer();