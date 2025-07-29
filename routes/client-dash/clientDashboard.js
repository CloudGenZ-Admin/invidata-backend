import express from 'express';
import {
  getMyProfile,
  getTeamUsers,
  createTeamUser,
  deleteTeamUser
} from '../../controllers/client-dash/clientDashController.js';

import { verifyToken } from '../../middlewares/auth.middleware.js';
import { checkUserTypeLimit } from '../../middlewares/checkUserTypeLimit.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { createTeamUserSchema } from '../../validators/team.validator.js';

const router = express.Router();

router.get('/profile', verifyToken, getMyProfile);
router.get('/team-users', verifyToken, getTeamUsers);
router.post('/team-users', verifyToken, checkUserTypeLimit, validate(createTeamUserSchema), createTeamUser);
router.delete('/team-users/:id', verifyToken, deleteTeamUser);

export default router;
