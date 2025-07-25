import { fileTypeFromFile } from 'file-type';


export async function validateMagicBytes(filePath) {
  const detected = await fileTypeFromFile(filePath);
  const allowed =[
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf'
];

  if (!detected || !allowed.includes(detected.mime)) {
    const detectedType = detected?.mime || 'unknown';
    throw new Error(
      `Invalid file content type detected: ${detectedType}. Only JPEG, PNG, GIF , WEBP and PDF are allowed.`
    );
  }
}