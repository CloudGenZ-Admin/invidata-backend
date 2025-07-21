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

    const plainPassword = 'kumar8435@';
    const hash = await bcrypt.hash(plainPassword, 10);

    const admin = await Admin.create({
      name: 'Super Admin',
      email: 'admin2@example.com',
      passwordHash: hash,
      role: 'SuperAdmin',
      status: 'Active'
    });

    console.log('✅ Admin seeded successfully:');
    console.log({
      id: admin.adminID,
      email: admin.email,
      role: admin.role,
      passwordUsed: plainPassword
    });

    process.exit(0);
  } catch (err) {
    console.error('❌ Error seeding admin:', err);
    process.exit(1);
  }
})();
