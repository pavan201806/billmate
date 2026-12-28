import type { Request } from 'express';

const detectBrowser = (ua: string): string => {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/Chrome\//i.test(ua) && !/Chromium\//i.test(ua)) return 'Chrome';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'Safari';
  return 'Browser';
};

const detectOs = (ua: string): string => {
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iOS/i.test(ua)) return 'iOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Device';
};

export const buildDeviceLabel = (userAgent: string, counterLabel?: string): string => {
  const clientDesc = `${detectBrowser(userAgent)} (${detectOs(userAgent)})`;
  const trimmedCounter = counterLabel?.trim();
  if (trimmedCounter) {
    return `${trimmedCounter.slice(0, 40)} — ${clientDesc}`;
  }
  return clientDesc;
};

export const getRequestIp = (req: Request): string => {
  return (req.ip || req.socket.remoteAddress || '').slice(0, 64);
};

export const getUserAgent = (req: Request): string => {
  return String(req.headers['user-agent'] ?? '').slice(0, 512);
};
