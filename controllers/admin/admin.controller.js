import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import env from '../../config/env.js';

const Admin = db.Admin;

const generateToken = (adminID, role) => {
    return jwt.sign({ adminID, role }, env.JWT_SECRET_ADMIN, { expiresIn: '8h' });
};

// API: Admin Login
export const login = async (req, res) => {
    const { email, password } = req.body;

    try {
        const admin = await Admin.findOne({ where: { email } });

        if (!admin || !(await bcrypt.compare(password, admin.passwordHash))) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }

        if (admin.status !== 'Active') {
            return res.status(403).json({ message: 'Your admin account is inactive.' });
        }

        res.status(200).json({
            message: 'Admin login successful.',
            token: generateToken(admin.adminID, admin.role),
            admin: {
                adminID: admin.adminID,
                name: admin.name,
                email: admin.email,
                role: admin.role
            }
        });
    } catch (error) {
        logger.error('Admin login failed:', error);
        res.status(500).json({ message: 'Server error during admin login.' });
    }
};