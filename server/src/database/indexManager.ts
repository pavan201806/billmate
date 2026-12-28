import type { IndexDescription, IndexSpecification } from 'mongodb';
import type mongoose from 'mongoose';

export interface DeclaredIndex {
  name: string;
  key: Record<string, 1 | -1 | string>;
  options: Record<string, unknown>;
}

export interface IndexConflict {
  name: string;
  reason: string;
  declared: DeclaredIndex;
  existing: IndexDescription;
}

export interface ModelIndexDiff {
  collectionName: string;
  unchanged: DeclaredIndex[];
  missing: DeclaredIndex[];
  conflicts: IndexConflict[];
  extra: IndexDescription[];
}

const canonicalKeyString = (key: Record<string, unknown>): string =>
  JSON.stringify(Object.entries(key).map(([field, dir]) => [field, dir]));

const canonicalizeValue = (value: unknown): unknown => {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  const sorted: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (v === undefined) continue;
    sorted[k] = canonicalizeValue(v);
  }
  return sorted;
};

const buildDefaultIndexName = (key: Record<string, unknown>): string =>
  Object.entries(key)
    .map(([field, dir]) => `${field}_${String(dir)}`)
    .join('_');

const relevantOptionEntries = (options: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  if (options.unique === true) out.unique = true;
  if (options.sparse === true) out.sparse = true;
  if (typeof options.expireAfterSeconds === 'number') {
    out.expireAfterSeconds = options.expireAfterSeconds;
  }
  if (options.partialFilterExpression !== undefined) {
    out.partialFilterExpression = canonicalizeValue(options.partialFilterExpression);
  }
  if (options.collation !== undefined) {
    out.collation = canonicalizeValue(options.collation);
  }
  return out;
};

const optionsMatch = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => {
  return JSON.stringify(relevantOptionEntries(a)) === JSON.stringify(relevantOptionEntries(b));
};

export const extractDeclaredIndexes = (model: mongoose.Model<unknown>): DeclaredIndex[] => {
  return model.schema.indexes().map(([fields, opts]) => {
    const rawOpts = (opts ?? {}) as Record<string, unknown>;
    const key = fields as Record<string, 1 | -1 | string>;
    const name = typeof rawOpts.name === 'string' ? rawOpts.name : buildDefaultIndexName(key);
    return { name, key, options: rawOpts };
  });
};

/**
 * Safely compares Mongoose-declared indexes against live MongoDB collection indexes.
 * Never proposes dropping existing or extra indexes automatically.
 */
export const compareModelIndexes = (
  collectionName: string,
  declared: readonly DeclaredIndex[],
  existing: readonly IndexDescription[],
): ModelIndexDiff => {
  const unchanged: DeclaredIndex[] = [];
  const missing: DeclaredIndex[] = [];
  const conflicts: IndexConflict[] = [];
  const matchedExistingNames = new Set<string>();

  for (const decl of declared) {
    const declKeyStr = canonicalKeyString(decl.key);
    const byName = existing.find((ex) => ex.name === decl.name);
    const byKey = existing.find(
      (ex) => canonicalKeyString(ex.key as Record<string, unknown>) === declKeyStr,
    );

    if (byName) {
      matchedExistingNames.add(byName.name ?? '');
      const keyMatches = canonicalKeyString(byName.key as Record<string, unknown>) === declKeyStr;
      const optMatches = optionsMatch(decl.options, byName as unknown as Record<string, unknown>);
      if (keyMatches && optMatches) {
        unchanged.push(decl);
      } else {
        conflicts.push({
          name: decl.name,
          reason: !keyMatches
            ? 'Existing index shares name with different key specification or key order.'
            : 'Existing index options (unique/sparse/TTL/partialFilterExpression/collation) differ from schema.',
          declared: decl,
          existing: byName,
        });
      }
      continue;
    }

    if (byKey) {
      matchedExistingNames.add(byKey.name ?? '');
      const optMatches = optionsMatch(decl.options, byKey as unknown as Record<string, unknown>);
      if (optMatches) {
        unchanged.push(decl);
      } else {
        conflicts.push({
          name: byKey.name ?? decl.name,
          reason:
            'Existing index covers identical keys with different options (unique/sparse/TTL/partialFilterExpression/collation).',
          declared: decl,
          existing: byKey,
        });
      }
      continue;
    }

    missing.push(decl);
  }

  const extra = existing.filter(
    (ex) => ex.name !== '_id_' && !matchedExistingNames.has(ex.name ?? ''),
  );

  return { collectionName, unchanged, missing, conflicts, extra };
};

export const applyMissingIndexes = async (
  model: mongoose.Model<unknown>,
  diff: ModelIndexDiff,
): Promise<string[]> => {
  if (diff.conflicts.length > 0) {
    throw new Error(
      `Refusing to create missing indexes on "${diff.collectionName}" while ${diff.conflicts.length} conflict(s) exist.`,
    );
  }
  const created: string[] = [];
  for (const idx of diff.missing) {
    const createOpts: Record<string, unknown> = {
      name: idx.name,
      ...relevantOptionEntries(idx.options),
    };
    const name = await model.collection.createIndex(idx.key as IndexSpecification, createOpts);
    created.push(name);
  }
  return created;
};
