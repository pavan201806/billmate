/**
 * Escapes regex metacharacters so user-supplied search terms are safe for MongoDB `$regex`
 * queries (prevents ReDoS and regex injection).
 */
export const escapeRegex = (raw: string): string => raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Collapses repeated internal whitespace, trims, and lowercases a name for normalized uniqueness
 * and deterministic sorting.
 */
export const normalizeLookupName = (raw: string): string =>
  raw.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Generates a URL-safe lowercase slug for category uniqueness within a business.
 */
export const slugifyCategoryName = (raw: string): string => {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'category';
};
