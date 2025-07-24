import multer from 'multer';


const storage = multer.memoryStorage();

export const partnerUpload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('Invalid file type. Allowed: JPG, PNG, PDF.'), false);
    }
    cb(null, true);
  }
}).fields([
  { name: 'panFile', maxCount: 1 },
  { name: 'incorporationFile', maxCount: 1 }
]);
