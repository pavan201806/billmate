import argon2 from 'argon2';

/**
 * OWASP-recommended baseline parameters for Argon2id password hashing.
 */
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
} as const;

export const hashPassword = async (plainPassword: string): Promise<string> => {
  if (!plainPassword || typeof plainPassword !== 'string') {
    throw new Error('Password must be a non-empty string.');
  }
  return argon2.hash(plainPassword, ARGON2_OPTIONS);
};

export const verifyPassword = async (
  passwordHash: string,
  plainPassword: string,
): Promise<boolean> => {
  if (!passwordHash || !plainPassword) {
    return false;
  }
  try {
    return await argon2.verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
};
