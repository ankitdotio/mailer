import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword, hashSecret, safeEqual } from '../src/lib/crypto.js';

describe('cryptographic helpers', () => {
  it('hashes and verifies passwords without storing the plaintext', async () => {
    const encoded = await hashPassword('correct-horse-battery-staple');
    expect(encoded).not.toContain('correct-horse');
    expect(await verifyPassword('correct-horse-battery-staple', encoded)).toBe(true);
    expect(await verifyPassword('wrong-password', encoded)).toBe(false);
  });

  it('uses stable HMAC digests for API key lookup', () => {
    expect(hashSecret('ep_live_example')).toBe(hashSecret('ep_live_example'));
    expect(hashSecret('ep_live_example')).not.toBe(hashSecret('ep_live_other'));
  });

  it('compares equal-length secrets safely', () => {
    expect(safeEqual('same', 'same')).toBe(true);
    expect(safeEqual('same', 'else')).toBe(false);
    expect(safeEqual('short', 'longer')).toBe(false);
  });
});
