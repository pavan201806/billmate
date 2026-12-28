import crypto from 'crypto';

export const generateOpaqueToken = (byteLength = 48): string => {
  return crypto.randomBytes(byteLength).toString('base64url');
};

export const hashToken = (rawToken: string): string => {
  if (!rawToken || typeof rawToken !== 'string') {
    throw new Error('Token must be a non-empty string.');
  }
  return crypto.createHash('sha256').update(rawToken).digest('hex');
};

export const safeCompareHashes = (hashA: string, hashB: string): boolean => {
  if (typeof hashA !== 'string' || typeof hashB !== 'string') {
    return false;
  }
  const bufA = Buffer.from(hashA, 'utf8');
  const bufB = Buffer.from(hashB, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
};
