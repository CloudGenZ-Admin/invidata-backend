import './config/env.js'; 
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import db from './models/index.js';
import logger from './utils/logger.js';

import './jobs/cleanupCron.js'; 

import authRoutes from './routes/auth.routes.js';

import partnerRoutes from './routes/partner/partner.routes.js';
import adminRoutes from './routes/admin/admin.routes.js';

import contactRoutes from './routes/contact/contact.routes.js'; 


import clientDashRoutes from './routes/client-dash/clientDashboard.js';
import subscriptionRoutes from './routes/client-dash/subscription.js';
import plansRoutes from './routes/client-dash/plans.js';


const app = express();


app.use(helmet());


const allowedOrigins = [
  'http://localhost:5173', // React dev environment
  'http://31.97.207.35',
  'https://dev1.invidata.tech'
  // 'https://your-production-domain.com' // Add your production frontend domain here
];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow server-to-server requests or tools like Postman (where origin is undefined)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('This origin is not allowed by CORS'));
    }
  },
  credentials: true,
};

app.use(cors(corsOptions));

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Invidata Backend API is healthy and running!'
  });
});

// API Routes for Authentication
app.use('/api/auth', authRoutes);
app.use('/api/partners', partnerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/contact', contactRoutes);

// API Routes for Client Dashboard
app.use('/api/client-dash/dashboard', clientDashRoutes);
app.use('/api/client-dash/subscription', subscriptionRoutes);
app.use('/api/client-dash/plans', plansRoutes);





// 404 Not Found handler for requests to non-existent routes
app.use((req, res, next) => {
  const error = new Error(`Route Not Found - ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
});

// Global Error Handler to catch all errors
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  
  // Do not leak stack trace in production for 500 errors
  const message = (process.env.NODE_ENV === 'production' && statusCode === 500)
    ? 'An unexpected error occurred on the server.'
    : err.message;
  
  // Log the full error stack for debugging
  logger.error(err.stack);
  
  res.status(statusCode).json({
    status: 'error',
    message: message
  });
});

// Health Check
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

    // Sync database schema When i tested i need this to sync the database schema with the models
    // remove this if you have any error trying to connect to the database
    await db.sequelize.sync({ alter: true });
    logger.info("Database schema synced (tables altered to match models).");

    const PORT = process.env.PORT || 3001;
    app.listen(PORT, () => {
      logger.info(`Server is running on port ${PORT} in ${process.env.NODE_ENV} mode.`);
    });

  } catch (err) {
    logger.error("Unable to start server or connect to the database:", err);
    process.exit(1); // Exit the process with a failure code
  }
};

startServer();
