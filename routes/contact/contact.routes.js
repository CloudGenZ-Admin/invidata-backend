import express from 'express';
import { handleContactForm } from '../../controllers/contact/contact.controller.js';

const router = express.Router();

router.post('/contact', handleContactForm);

export default router;
