import { Injectable, PipeTransform, BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import * as path from 'node:path';
import * as fs from 'node:fs';
import crypto from 'node:crypto';

import { MEDIA_ROOT } from './media';

export interface CompressionOptions {
  width?: number;
  height?: number;
  folder?: string;
  ext?: string;
}

@Injectable()
export class ImageCompressionPipe implements PipeTransform<Express.Multer.File, Promise<string>> {
  constructor(private readonly options: CompressionOptions = {}) {}

  async transform(file: Express.Multer.File): Promise<string> {
    if (!file) {
      throw new BadRequestException('No image file provided');
    }

    const width = this.options.width ?? 200; // width 200px
    const height = this.options.height ?? 200; // height 200px
    const uploadDir = this.options.folder ?? MEDIA_ROOT;
    const ext = this.options.ext ?? 'jpg';

    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const filename = `${crypto.randomUUID()}.${ext}`; // Save as JPG format
    const outputPath = path.join(uploadDir, filename);

    // Resize and compress to JPEG
    await sharp(file.buffer)
      .rotate() // Auto-orients the image based on EXIF data
      .resize({ width, height, withoutEnlargement: true }) // Optional: prevents oversized dimensions
      .toFile(outputPath);

    return filename;
  }
}
