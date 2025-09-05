import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import Joi from 'joi';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


dotenv.config({ path: path.join(__dirname, '..', '.env') });

const envSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').required(),
  PORT: Joi.number().default(3000),

  
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required().not(Joi.ref('JWT_SECRET')),
  JWT_SECRET_ADMIN: Joi.string().min(32).required(),
  
  BREVO_HOST: Joi.string().default('smtp-relay.brevo.com'),
  BREVO_PORT: Joi.number().default(587),
  BREVO_USER: Joi.string().email().required(),
  BREVO_PASS: Joi.string().required(),

  BREVO_API_KEY : Joi.string().required(),
  BREVO_SENDER_EMAIL : Joi.string().email().required(),
  BREVO_SENDER_NAME : Joi.string().required(),


  FRONTEND_URL: Joi.string().uri().required(),
  BACKEND_URL: Joi.string().uri().required(),

  
  CASHFREE_API_URL: Joi.string().uri().default('https://sandbox.cashfree.com/pg'),
  CASHFREE_CLIENT_ID: Joi.string().required(),
  CASHFREE_CLIENT_SECRET: Joi.string().required(),
  CASHFREE_WEBHOOK_SECRET: Joi.string().required(),

  FAST2SMS_API_KEY: Joi.string().required(),
  FAST2SMS_SENDER_ID: Joi.string().required(),
  FAST2SMS_MESSAGE_ID:Joi.string().required(),

  DB_HOST: Joi.string().required(),
  DB_USER: Joi.string().required(),
  DB_PASS: Joi.string().required(),
  DB_NAME: Joi.string().required(),
  DB_DIALECT: Joi.string().valid('mysql', 'postgres', 'mssql').required()
}).unknown();

const { error, value: env } = envSchema.validate(process.env, { abortEarly: false });
if (error) {
  console.error(' Env validation failed:', error.message);
  process.exit(1);
}

export default env ;