import express from 'express';
import { validate } from '../../middlewares/validate.middleware.js';
import { verifyToken, isTeamOwner, isSubUser } from '../../middlewares/auth.middleware.js';
import { 
    updateProfileSchema, 
    addSubUserSchema,
    updateSubUserSchema,
    changePasswordSchema,
    changeSubUserPasswordSchema
} from '../../validators/dashboard.validator.js';
import {
    getProfile,
    updateProfile,
    getCredits,
    changePassword,
    listSubUsers,
    addSubUser,
    updateSubUser,
    deleteSubUser,
    changeSubUserPassword
} from '../../controllers/client-dash/dashboard.controller.js';
import subscriptionRoutes from './subscription.routes.js';

const router = express.Router();

//  verifyToken middleware to all routes in this file
router.use(verifyToken);

// Mount subscription routes
router.use('/me', subscriptionRoutes);

// --- Routes for All Authenticated Users ---
router.get('/profile', getProfile);
router.put('/profile', validate(updateProfileSchema), updateProfile);
router.get('/credits', getCredits);

// --- Route for Sub-users only ---
router.put('/password', validate(changePasswordSchema), changePassword);

// --- Routes for Team Owners (Multiple User) only ---
router.get('/subusers', isTeamOwner, listSubUsers);
router.post('/subusers', isTeamOwner, validate(addSubUserSchema), addSubUser);
router.put('/subusers/:id', isTeamOwner, validate(updateSubUserSchema), updateSubUser);
router.put('/subusers/:id/change-password', isTeamOwner, validate(changeSubUserPasswordSchema), changeSubUserPassword);
router.delete('/subusers/:id', isTeamOwner, deleteSubUser);

export default router;