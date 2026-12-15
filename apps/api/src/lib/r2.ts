import crypto from 'node:crypto';
import { env } from '../config/env';

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function encodeRfc3986Segment(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function isR2Configured(): boolean {
  return Boolean(
    env.R2_ACCOUNT_ID &&
      env.R2_ACCESS_KEY_ID &&
      env.R2_SECRET_ACCESS_KEY &&
      env.R2_BUCKET_NAME &&
      env.R2_PUBLIC_URL,
  );
}

function buildSignedR2Request(
  method: 'PUT' | 'DELETE',
  key: string,
  payload: Buffer,
  contentType?: string,
): { url: string; headers: Record<string, string> } {
  const host = `${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const cleanKey = key.replace(/^\/+/, '');
  const encodedKey = cleanKey.split('/').map(encodeRfc3986Segment).join('/');
  const canonicalUri = `/${encodeRfc3986Segment(env.R2_BUCKET_NAME)}/${encodedKey}`;
  const url = `https://${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(payload);

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${env.R2_SECRET_ACCESS_KEY}`, dateStamp);
  const kRegion = hmacSha256(kDate, 'auto');
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${env.R2_ACCESS_KEY_ID}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorization,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    headers['Content-Type'] = contentType;
  }

  return { url, headers };
}

/**
 * Sube un archivo al bucket Cloudflare R2 usando firma AWS SigV4 sin SDK externo.
 */
export async function uploadObjectToR2(
  key: string,
  buffer: Buffer,
  contentType: string,
): Promise<string> {
  const { url, headers } = buildSignedR2Request('PUT', key, buffer, contentType);
  const res = await fetch(url, {
    method: 'PUT',
    headers,
    body: new Uint8Array(buffer),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Error subiendo imagen a R2 (${res.status}): ${detail.slice(0, 200)}`);
  }

  const cleanKey = key.replace(/^\/+/, '');
  return `${env.R2_PUBLIC_URL}/${cleanKey}`;
}

export function extractR2KeyFromPublicUrl(url: string): string | null {
  if (!env.R2_PUBLIC_URL) return null;
  const prefix = `${env.R2_PUBLIC_URL}/`;
  if (!url.startsWith(prefix)) return null;
  return url.slice(prefix.length);
}

export async function deleteObjectFromR2(key: string): Promise<void> {
  if (!isR2Configured()) return;
  const { url, headers } = buildSignedR2Request('DELETE', key, Buffer.alloc(0));
  await fetch(url, { method: 'DELETE', headers }).catch(() => {
    // Ignorar fallo transitorio al limpiar objeto huerfano en R2.
  });
}
