import './config/env.js';
import express from 'express';
import db from './models/index.js';
import cors from 'cors';
import cookieParser from 'cookie-parser';

import logger from './utils/logger.js';
import authRoutes from './routes/auth.routes.js';

const app = express();

// ✅ CORS Setup for React
const allowedOrigins = [
  'http://localhost:3000', // React dev
   // Production frontend domain
];

const corsOptions = {
  origin: allowedOrigins,
  credentials: true, // Allow cookies (for JWT)
};

app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());

// Health Check
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Invidata Backend Running '
  });
});

//  Routes
app.use('/api/auth', authRoutes);

//  Global Error Handling
app.use((err, req, res, next) => {
  logger.error(err.stack);
  res.status(500).json({ message: 'Internal Server Error' });
});

//  Start Server After DB
const startServer = async () => {
  try {
    console.log(" Authenticating DB...");
    await db.sequelize.authenticate();
    console.log(" DB connected");

    if (process.env.NODE_ENV !== 'production') {
      console.log("Syncing Models...");
      await db.sequelize.sync({ alter: true });
      console.log("Models synced");
    }

    const PORT = process.env.PORT || 3001;
    console.log(`Starting server on PORT ${PORT}...`);

    app.listen(PORT, () => {
      console.log(` Server running on port ${PORT}`);
    });

  } catch (err) {
    console.log("❌ ERROR:", err);
    process.exit(1);
  }
};


startServer();
