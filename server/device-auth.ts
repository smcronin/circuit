import { createHash, randomBytes } from 'node:crypto';
import type { NeonQueryFunction } from '@neondatabase/serverless';

export const deviceCookieName = '__Host-circuit-weight-device';

// The public device code is only an approval identifier. The random cookie is
// required on every request and is never accessible to browser JavaScript.
export async function approvedDevice(
  cookieHeader: string, profileId: string, sql: NeonQueryFunction<false, false>
) {
  const cookie = cookieHeader.split(';').map(value => value.trim())
    .find(value => value.startsWith(deviceCookieName + '='));
  const existing = cookie?.slice(deviceCookieName.length + 1);
  const secret = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : randomBytes(32).toString('hex');
  const fingerprint = createHash('sha256').update(`circuit-weights-v1\0${profileId}\0${secret}`)
    .digest('base64url').slice(0, 22);
  const [device] = await sql`
    SELECT d.owner_hash FROM circuit_weight_devices d JOIN circuit_app_state a
    ON d.owner_hash = encode(sha256(convert_to(a.profile->>'id','UTF8')),'hex')
    WHERE a.singleton AND d.fingerprint=${fingerprint}
  `;
  return {
    owner: device?.owner_hash as string | undefined,
    code: fingerprint,
    cookie: !existing || secret !== existing || device
      ? `${deviceCookieName}=${secret}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict`
      : undefined,
  };
}
