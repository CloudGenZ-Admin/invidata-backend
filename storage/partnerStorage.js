import multer from 'multer';
import path from 'path';
import fs from 'fs';


const storage = multer.diskStorage({
    destination: (req, file, cb) => {
       const partnerId = req.partner?.partnerID || 'temp';
        const dir = path.join(process.cwd(), 'uploads', 'partners', partnerId.toString());
        fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
    }
})


export const partnerUpload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {

        const allowed = ['image/jpeg', 'image/png', 'application/pdf'];
        if (!allowed.includes(file.mimetype)) {
            return cb(new Error('Invalid file type. Allowed: JPG, PNG, PDF.'), false);
        }
        cb(null, true);
    }

}).fields([
    {name:'panFile' , maxCount:1},
    {name:'incorporationFile', maxCount:1}
])