import mmmagic from 'mmmagic';
const { Magic, MAGIC_MIME_TYPE } = mmmagic;
const magic = new Magic(MAGIC_MIME_TYPE);

export function validateMagicBytes(filePath) { 
    return new Promise((resolve, reject) => {
        magic.detectFile(filePath, (err, result) => {
            if (err) {
                console.error(`mmmagic validation failed for ${filePath}:`, err);
                return reject(new Error('Could not determine file type due to a server error.'));
            }

            const allowed = ['image/jpeg', 'image/png', 'application/pdf'];

            if (!result || !allowed.includes(result)) {
                const detectedType = result || 'unknown';
                return reject(new Error(`Invalid file content type detected: ${detectedType}. Only JPEG, PNG, and PDF are allowed.`));
            }

           
            resolve();
        });
    });
}