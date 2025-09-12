import cron from "node-cron";
import { Op } from "sequelize";
import logger from '../utils/logger.js';
import db from '../models/index.js';
import { cancelSubscription } from "../services/cashfree.service.js";

cron.schedule("*/10 * * * * *", async () => {
  logger.info("Cron Job Started: Expired subscriptions check");

  try {
    const now = new Date();

    const expiredUsers = await db.User.findAll({
      where: {
        userType: { [Op.in]: ["Single User", "Multiple User"] },
        subscriptionExpiryDate: { [Op.lt]: now },
      },
      include: [
        {
          model: db.User,
          as: "TeamUsers",
        },
      ],
    });

    if (expiredUsers.length === 0) {
      logger.info("No expired subscriptions found");
      return;
    }
    
    for (const user of expiredUsers) {
      try {
        if(user.cashfreeSubscriptionID){
          await cancelSubscription(user.cashfreeSubscriptionID);
        }
      } catch (error) {
        logger.error("Subscription already cancelled")
      }
      

      user.subscriptionExpiryDate = null;
      user.shareCredit = 0;
      user.usedCredit = 0;
      user.maxSubUser=0; 
      user.cashfreeSubscriptionID=null;
      await user.save();

      logger.info(
        `Reset Done -> UserID: ${user.userID}, Type: ${user.userType}, shareCredit=0, usedCredit=0`
      );

      if (user.userType === "Multiple User" && user.TeamUsers?.length > 0) {
        for (const subUser of user.TeamUsers) {
          subUser.isBlocked = true;
          await subUser.save();

          logger.info(
            `Blocked Sub User -> UserID: ${subUser.userID}, Email: ${subUser.userEmail}, ParentID: ${user.userID}`
          );
        }
      }
    }

    logger.info("Cron Job Completed: Expired subscriptions processed");
  } catch (error) {
    logger.error("Error in cron job:", error);
  }
});
