import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import multer from 'multer';
import FileType from 'file-type';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const EXT_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const uploadImagesMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxFileSizeBytes,
    files: env.maxFilesPerRequest,
  },
}).array('images', env.maxFilesPerRequest);

export interface ValidatedUpload {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  relativeUrl: string;
  diskPath: string;
}

/**
 * Validates uploaded files via magic bytes (file-type) and saves them to the target subfolder with UUID names.
 */
export async function validateAndSaveImages(
  files: Express.Multer.File[] | undefined,
  subfolder: 'classrooms' | 'issues'
): Promise<ValidatedUpload[]> {
  if (!files || files.length === 0) return [];
  if (files.length > env.maxFilesPerRequest) {
    throw new AppError(400, `Maximum ${env.maxFilesPerRequest} images allowed per request`, 'TOO_MANY_FILES');
  }

  const targetDir = path.join(env.uploadDir, subfolder);
  await fs.mkdir(targetDir, { recursive: true });

  const results: ValidatedUpload[] = [];

  for (const file of files) {
    if (file.size > env.maxFileSizeBytes) {
      throw new AppError(400, `File exceeds maximum size of ${env.maxFileSizeBytes / (1024 * 1024)} MB`, 'FILE_TOO_LARGE');
    }

    const detected = await FileType.fromBuffer(file.buffer);
    if (!detected || !ALLOWED_MIME_TYPES.has(detected.mime)) {
      throw new AppError(400, 'Invalid file type. Only JPEG, PNG, and WebP images are allowed.', 'INVALID_FILE_TYPE');
    }

    const ext = EXT_MAP[detected.mime];
    const filename = `${crypto.randomUUID()}.${ext}`;
    const diskPath = path.join(targetDir, filename);
    await fs.writeFile(diskPath, file.buffer);

    const relativeUrl =
      subfolder === 'classrooms'
        ? `/uploads/classrooms/${filename}`
        : `/api/issues/images/file/${filename}`;

    results.push({
      filename,
      mimeType: detected.mime,
      buffer: file.buffer,
      relativeUrl,
      diskPath,
    });
  }

  return results;
}
