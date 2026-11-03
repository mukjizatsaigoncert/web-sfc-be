/**
 * One-time-use-window token for POST /api/upload authorization on
 * certification-application entries (see restrict-upload.ts). HMAC-signed
 * and stateless — no Redis/DB storage needed.
 *
 * Trade-off vs. the previous Redis-backed version: the token isn't deleted
 * after first use, so a leaked token stays valid for the full TTL window
 * instead of being single-use. Acceptable here since it only authorizes
 * attaching files to the one refId it was minted for, and the window is 5
 * minutes.
 */
import crypto from 'crypto';

const TTL_SECONDS = 300;

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET is required to sign upload tokens');
  return s;
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', secret()).update(payload).digest('hex');
}

export function mintUploadToken(refId: string | number): string {
  const expires = Date.now() + TTL_SECONDS * 1000;
  const payload = `${refId}.${expires}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyUploadToken(refId: string | number, token: string): boolean {
  const parts = (token ?? '').split('.');
  if (parts.length !== 3) return false;
  const [tokenRefId, expiresStr, sig] = parts;
  if (tokenRefId !== String(refId)) return false;
  if (!Number.isFinite(Number(expiresStr)) || Date.now() > Number(expiresStr)) return false;

  const expected = sign(`${tokenRefId}.${expiresStr}`);
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(sig);
  return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
}
