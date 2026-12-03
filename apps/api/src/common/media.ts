import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BadRequestException, Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import type { Response } from 'express';
import multer from 'multer';

export const MEDIA_ROOT = path.resolve(process.cwd(), 'uploads', 'media');
fs.mkdirSync(MEDIA_ROOT, { recursive: true });

const ALLOWED_IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const ALLOWED_EXT_SET = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

export const imageMulterOptions: MulterOptions = {
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(MEDIA_ROOT, { recursive: true });
      cb(null, MEDIA_ROOT);
    },
    filename: (_req, file, cb) => {
      const mimeExt = ALLOWED_IMAGE_MIME_TO_EXT[file.mimetype.toLowerCase()];
      const origExt = path.extname(file.originalname).toLowerCase();
      const safeExt = mimeExt || (ALLOWED_EXT_SET.has(origExt) ? origExt : '.jpg');
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max
  },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TO_EXT[mime] || (ext && !ALLOWED_EXT_SET.has(ext))) {
      cb(new BadRequestException('Only PNG, JPG, WebP, or GIF image files are allowed.'), false);
      return;
    }
    cb(null, true);
  },
};

@Controller('api/media')
export class MediaController {
  @Get(':storedName')
  serveImage(@Param('storedName') storedName: string, @Res() res: Response) {
    const safeName = path.basename(storedName || '');
    if (!/^[0-9a-f-]+\.(png|jpe?g|webp|gif)$/i.test(safeName)) {
      throw new NotFoundException('Media asset not found');
    }
    const resolved = path.resolve(MEDIA_ROOT, safeName);
    if (!resolved.startsWith(MEDIA_ROOT + path.sep) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Media asset not found');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  }
}
