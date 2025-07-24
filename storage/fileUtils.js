import fs from 'fs/promises';
import path from 'path';

export async function saveFileFromMemory(file, partnerId) {
  const dir = path.join(process.cwd(), 'uploads', 'partners', partnerId.toString());
  await fs.mkdir(dir, { recursive: true });

  const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
  const ext = path.extname(file.originalname);
  const fileName = `${file.fieldname}-${uniqueSuffix}${ext}`;
  const fullPath = path.join(dir, fileName);

  await fs.writeFile(fullPath, file.buffer);
  return fullPath;
}
