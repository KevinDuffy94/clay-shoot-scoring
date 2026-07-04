import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 10;

// A precomputed dummy hash used to keep verifyPassword's timing consistent
// even when no real hash exists (e.g. unknown user during login), preventing
// user-enumeration via response-time side channels.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing-safety', SALT_ROUNDS);

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  return bcrypt.compare(plain, hash ?? DUMMY_HASH);
}
