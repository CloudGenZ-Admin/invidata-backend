import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import logger from '../../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DOWNLOADS_DIR = path.join(__dirname, '../../downloads');


export const downloadSoftware = async (req, res) => {
  try {
    const user = req.user;

    const filePath = path.join(DOWNLOADS_DIR, 'INVImanager.zip');

    // Check if file exists
    if (!fs.existsSync(filePath)) {
      logger.error('Download file not found', { filePath });
      return res.status(404).json({ message: 'Software file not found. Please contact support.' });
    }

    // Log successful download
    logger.info(`Software download initiated`, { 
      userId: user.userID, 
      userEmail: user.userEmail,
      userType: user.userType
    });

    // Set headers for file download
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="INVImanager.zip"');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');

    // Stream the file
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);

    fileStream.on('error', (err) => {
      logger.error('Error streaming download file', { error: err.message, userId: user.userID });
      if (!res.headersSent) {
        res.status(500).json({ message: 'Error downloading file.' });
      }
    });

  } catch (error) {
    logger.error('Download error:', { message: error.message, stack: error.stack });
    return res.status(500).json({ message: 'Failed to process download request.' });
  }
};
