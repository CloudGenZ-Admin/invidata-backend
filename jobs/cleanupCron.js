import fs from 'fs';
import path from 'path';
import cron from 'node-cron';
import logger from '../utils/logger.js';
import db from '../models/index.js';

const PartnerDocument = db.PartnerDocument;
const baseDir = path.join(process.cwd(), 'uploads', 'partners');

async function cleanupOrphans() {
    logger.info('Starting orphan file cleanup job...');

    if (!fs.existsSync(baseDir)) {
        logger.warn(`Uploads directory not found: ${baseDir}. Skipping job.`);
        return;
    }
    
    const allDbDocs = await PartnerDocument.findAll({
        attributes: ['filePath'],
        raw: true,
    });


    

    const dbFilePaths = new Set(allDbDocs.map(doc => doc.filePath));

    const partnerDirs = fs.readdirSync(baseDir);
    for (const partnerId of partnerDirs) {
        const partnerPath = path.join(baseDir, partnerId);
        if (!fs.statSync(partnerPath).isDirectory()) continue; 

        const files = fs.readdirSync(partnerPath);
        for (const file of files) {
            const fullPath = path.join(partnerPath, file);
            const relativePath = path.join('uploads', 'partners', partnerId, file);

            if (!dbFilePaths.has(relativePath)) {
                logger.info(`Deleting orphan file: ${fullPath}`);
                fs.unlinkSync(fullPath);
            }
        }
    }

    logger.info('Orphan file cleanup job finished.');
}

cron.schedule('0 2 * * *', () => {
    cleanupOrphans().catch(err => {
        logger.error('Orphan cleanup job failed with an error:', err);
    });
});

logger.info('Orphan cleanup cron job scheduled to run every day at 2:00 AM.');

