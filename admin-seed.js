// seed-admin.js
import 'dotenv/config';
import bcrypt from 'bcrypt';
import db from './models/index.js'; 
const { sequelize, Admin } = db;

(async () => {
  try {
    console.log('🔄 Connecting to DB...');
    await sequelize.authenticate();
    console.log('✅ DB connected!');

    // Table create/ensure
    await sequelize.sync();

    const plainPassword = 'Temp@123';
    const hash = await bcrypt.hash(plainPassword, 10);

   const admin = await Admin.create({
  userFullname: 'Super Admin',
  userName: 'Super Admin', // must be unique
  userEmail: 'admin@admin.com',
  userMobile: '9999999999',  // or any valid number
  userPassword: hash,
  userType: 'SuperAdmin'
});

    console.log('✅ Admin seeded successfully:');
    console.log({
      id: admin.adminID,
      email: admin.userEmail,
      role: admin.userType,
      passwordUsed: plainPassword,
      mobile: admin.userMobile
    });
    

    process.exit(0);
  } catch (err) {
    console.error('❌ Error seeding admin:', err);
    process.exit(1);
  }
})();
