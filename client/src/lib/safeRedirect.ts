/**
 * Validates post-login redirect targets to allow only internal relative paths.
 * Prevents open-redirect attacks (e.g., "//evil.com" or "https://evil.com").
 */
export const getSafeNextPath = (
  raw: string | null | undefined,
  fallback = '/dashboard',
): string => {
  if (!raw || typeof raw !== 'string') {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  if (
    trimmed.startsWith('/login') ||
    trimmed.startsWith('/forgot-password') ||
    trimmed.startsWith('/reset-password') ||
    trimmed.startsWith('/session-expired')
  ) {
    return fallback;
  }
  return trimmed;
};
