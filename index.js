import './config/env.js';
import express from 'express';
import db from './models/index.js';
import logger from './utils/logger.js';

const app = express();

// Middelware
app.use(express.json());

//Cheking BE Running 

app.get('/',(req,res)=>{
    res.status(200).json({
        status:'success',
        message:'Invidata Backend Running'
    })
})

// Server Start After Db Connection
const startServer = async () => {
    try{
         await db.sequelize.authenticate();
         logger.info('Database connection established successfully.');

         // Remove or disable in production
         // Use migrations instead of sync({ alter: true })
         if (process.env.NODE_ENV !== 'production') {
          await db.sequelize.sync({ alter: true });
         logger.info('✅ Models synced with database.');
        }

         const PORT = process.env.PORT || 3000;
         app.listen(PORT, () => {
         logger.info(`Server is running on port ${PORT}`);
         console.log(`Server is running on port ${PORT}`);
      });
    }
    catch (error) {
        logger.error('Unable to connect to the database:', error);
        process.exit(1); // Exit the process with failure
    }
}

startServer();