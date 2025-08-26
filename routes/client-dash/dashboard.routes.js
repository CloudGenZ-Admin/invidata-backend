import express from 'express';
import { validate } from '../../middlewares/validate.middleware.js';
import { verifyToken, isTeamOwner, isSubUser } from '../../middlewares/auth.middleware.js';
import { 
    updateProfileSchema, 
    addSubUserSchema,
    updateSubUserSchema,
    changePasswordSchema,
    changeSubUserPasswordSchema,
     toggleBlockSubUserSchema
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
    changeSubUserPassword,
    toggleBlockSubUser
} from '../../controllers/client-dash/dashboard.controller.js';
import subscriptionRoutes from './subscription.routes.js';

const router = express.Router();


router.use(verifyToken);


router.use('/me', subscriptionRoutes);


router.get('/profile', getProfile);
router.put('/profile', validate(updateProfileSchema), updateProfile);
router.get('/credits', getCredits);


router.put('/password', validate(changePasswordSchema), changePassword);


router.get('/subusers', isTeamOwner, listSubUsers);
router.post('/subusers', isTeamOwner, validate(addSubUserSchema), addSubUser);
router.put('/subusers/:id', isTeamOwner, validate(updateSubUserSchema), updateSubUser);
router.put('/subusers/:id/change-password', isTeamOwner, validate(changeSubUserPasswordSchema), changeSubUserPassword);
router.delete('/subusers/:id', isTeamOwner, deleteSubUser);


router.put(
  '/subusers/:id/block',
  isTeamOwner,
  validate(toggleBlockSubUserSchema),
  toggleBlockSubUser
);

export default router;