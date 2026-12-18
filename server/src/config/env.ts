import dotenv from 'dotenv';
import path from 'path';

// Load root .env first, then server/.env if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  port: Number(process.env.PORT ?? 5000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  corsOrigin: (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  databaseUrl: process.env.DATABASE_URL ?? '',
  directUrl: process.env.DIRECT_URL ?? '',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-insecure-secret-change-in-env',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
  campusTimezone: process.env.CAMPUS_TIMEZONE ?? 'Asia/Kolkata',
  bookingOpenTime: process.env.BOOKING_OPEN_TIME ?? '07:00',
  bookingCloseTime: process.env.BOOKING_CLOSE_TIME ?? '21:00',
  maxBookingHours: Number(process.env.MAX_BOOKING_HOURS ?? 4),
  maxAdvanceDays: Number(process.env.MAX_ADVANCE_DAYS ?? 90),
  reservedLookaheadMinutes: Number(process.env.RESERVED_LOOKAHEAD_MINUTES ?? 60),
  uploadDir: path.resolve(__dirname, '../../', process.env.UPLOAD_DIR ?? './uploads'),
  maxFileSizeBytes: Number(process.env.MAX_FILE_SIZE_MB ?? 5) * 1024 * 1024,
  maxFilesPerRequest: Number(process.env.MAX_FILES_PER_REQUEST ?? 5),
  spamMode: (process.env.SPAM_MODE ?? 'FULL') as 'OFF' | 'SHADOW' | 'FLAG_ONLY' | 'FULL',
};
