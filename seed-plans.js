import 'dotenv/config';
import db from './models/index.js';

const { sequelize, Plan } = db;

(async () => {
  try {
    console.log('🔄 Connecting to DB...');
    await sequelize.authenticate();
    console.log('✅ DB connected!');

    // Ensure DB schema is in sync
    await sequelize.sync();

    const basePriceINR = 1000;
    const usdConversionRate = 83;
    const singleUserPrice = +(basePriceINR / usdConversionRate).toFixed(2);
    const multiUserPrice = +(singleUserPrice * 0.9).toFixed(2); 

    // Insert Single User Plan
    const [singleUserPlan, singleCreated] = await Plan.findOrCreate({
      where: { planName: 'Single User' },
      defaults: {
        durationMonths: 12,
        price: singleUserPrice,
        shareCredit: 0,
        isEditable: true,
        teamSize: 0 // ✅ NEW
      }
    });

    // Insert Multi User Plan
    const [multiUserPlan, multiCreated] = await Plan.findOrCreate({
      where: { planName: 'Multi User' },
      defaults: {
        durationMonths: 12,
        price: multiUserPrice,
        shareCredit: 0,
        isEditable: true,
        teamSize: 10 // ✅ NEW
      }
    });

    console.log('✅ Plans seeded successfully:');
    console.table([
      {
        id: singleUserPlan.planID,
        plan: singleUserPlan.planName,
        price: singleUserPlan.price,
        teamSize: singleUserPlan.teamSize
      },
      {
        id: multiUserPlan.planID,
        plan: multiUserPlan.planName,
        price: multiUserPlan.price,
        teamSize: multiUserPlan.teamSize
      }
    ]);

    process.exit(0);
  } catch (err) {
    console.error('❌ Error seeding plans:', err);
    process.exit(1);
  }
})();
