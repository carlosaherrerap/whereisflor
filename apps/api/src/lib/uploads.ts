import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env';
import {
  deleteObjectFromR2,
  extractR2KeyFromPublicUrl,
  isR2Configured,
  uploadObjectToR2,
} from './r2';

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

export function getUploadsRootDir(): string {
  if (env.UPLOADS_DIR) {
    return path.resolve(env.UPLOADS_DIR);
  }
  // Cuando se corre desde apps/api o raiz del workspace, unifica a <root>/uploads
  const cwd = process.cwd();
  const base =
    cwd.endsWith(path.join('apps', 'api')) || cwd.endsWith('apps/api')
      ? path.resolve(cwd, '../..')
      : cwd;
  return path.resolve(base, 'uploads');
}

export function ensureProductUploadsDir(): string {
  const dir = path.join(getUploadsRootDir(), 'products');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getExtensionForImageMime(mimeType: string): string | null {
  return ALLOWED_MIME_TO_EXT[mimeType.toLowerCase()] ?? null;
}

export function saveProductImageBuffer(productId: number, buffer: Buffer, ext: string): string {
  const dir = ensureProductUploadsDir();
  const safeName = `prod-${productId}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const fullPath = path.join(dir, safeName);
  fs.writeFileSync(fullPath, buffer);
  return `/uploads/products/${safeName}`;
}

/**
 * Guarda imagen de producto en Cloudflare R2 cuando esta configurado, o en disco local.
 */
export async function saveProductImage(
  productId: number,
  buffer: Buffer,
  ext: string,
  mimeType: string,
): Promise<string> {
  if (isR2Configured()) {
    const key = `products/prod-${productId}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    return uploadObjectToR2(key, buffer, mimeType);
  }
  return saveProductImageBuffer(productId, buffer, ext);
}

export async function deleteUploadedProductImage(url: string): Promise<void> {
  const r2Key = extractR2KeyFromPublicUrl(url);
  if (r2Key) {
    await deleteObjectFromR2(r2Key);
    return;
  }
  deleteUploadedFileByUrl(url);
}

export function deleteUploadedFileByUrl(url: string): void {
  if (!url.startsWith('/uploads/')) return;
  const rel = url.replace(/^\/uploads\//, '');
  const root = getUploadsRootDir();
  const resolved = path.resolve(root, rel);
  if (!resolved.startsWith(root)) return;
  try {
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Ignorar si ya fue eliminado en disco.
  }
}
