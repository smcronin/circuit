import { createHash } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { approvedDevice } from '../server/device-auth';
import { completionPolicy, containsPrivateValue, MAX_BODY_BYTES, MODEL, PRICE_LIMIT, safeProviderKey } from '../server/ai-policy';

type Request = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { setHeader(name: string, value: string): void; status(code: number): Response; json(value: unknown): unknown };
export const config = { maxDuration: 60 };

export default async function ai(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}` ||
      req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).json({ error: 'origin' });
  if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type']))) {
    return res.status(415).json({ error: 'content_type' });
  }
  if (Number(req.headers['content-length']) > MAX_BODY_BYTES) return res.status(413).json({ error: 'size' });

  let body: { profileId: string; requestId: string; operation: string; prompt: string };
  let policy;
  try {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return res.status(413).json({ error: 'size' });
    body = JSON.parse(raw);
    if (!body || Object.keys(body).some(key => !['profileId','requestId','operation','prompt'].includes(key)) ||
        typeof body.profileId !== 'string' || body.profileId.length < 10 || body.profileId.length > 200 ||
        typeof body.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId)) {
      return res.status(400).json({ error: 'invalid_request' });
    }
    policy = completionPolicy(body.operation, body.prompt);
    if (!policy) return res.status(400).json({ error: 'invalid_request' });
  } catch { return res.status(400).json({ error: 'invalid_request' }); }

  try {
    const sql = neon(process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL || '');
    const device = await approvedDevice(String(req.headers.cookie || ''), body.profileId, sql);
    if (device.cookie) res.setHeader('Set-Cookie', device.cookie);
    if (!device.owner) return res.status(401).json({ error: 'device_approval_required', deviceCode: device.code });
    const key = process.env.OPENROUTER_API_KEY;
    if (!key || process.env.VERCEL_ENV !== 'production') return res.status(503).json({ error: 'ai_unconfigured' });
    if (containsPrivateValue(body.prompt)) return res.status(400).json({ error: 'invalid_request' });

    // Check the actual provider configuration before every possible paid call.
    // Never relay provider error bodies, headers, request objects or key metadata.
    const keyResponse = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (!keyResponse.ok) return res.status(503).json({ error: 'provider_configuration' });
    const keyInfo = await keyResponse.json();
    if (!keyInfo?.data || !safeProviderKey(keyInfo.data, policy.reserveMicros)) {
      return res.status(503).json({ error: 'provider_configuration' });
    }
    const inputHash = createHash('sha256').update(JSON.stringify({ operation: body.operation, prompt: body.prompt, model: MODEL })).digest('hex');
    const [reservation] = await sql`
      SELECT circuit_reserve_ai(${body.requestId}::uuid,${device.owner},${inputHash},${body.operation},${policy.reserveMicros}::integer) AS result
    `;
    const result = reservation?.result;
    if (result?.status === 'complete' && result.response && !containsPrivateValue(JSON.stringify(result.response))) {
      return res.status(200).json(result.response);
    }
    if (result?.status !== 'reserved') {
      const code = result?.status === 'budget' ? 'budget_exhausted' : result?.status === 'limited' ? 'rate_limited' : 'request_unavailable';
      return res.status(429).json({ error: code });
    }

    let completion: { choices: { message: { content: string } }[] } | null = null;
    try {
      const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(40000),
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL, messages: [{ role: 'system', content: policy.system }, { role: 'user', content: body.prompt }],
          max_tokens: policy.tokens, stream: false, reasoning: { effort: 'minimal' },
          ...(policy.json ? { response_format: { type: 'json_object' } } : {}),
          provider: { require_parameters: true, data_collection: 'deny', max_price: PRICE_LIMIT },
        }),
      });
      if (!upstream.ok) throw new Error('upstream');
      const data = await upstream.json();
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim() || content.length > 100000 ||
          data.choices[0].finish_reason === 'length' || containsPrivateValue(content)) throw new Error('content');
      if (policy.json) JSON.parse(content);
      completion = { choices: [{ message: { content } }] };
    } catch {
      // An uncertain or failed call consumes its reservation and is not retried.
    }
    await sql.transaction([
      sql`UPDATE circuit_ai_requests SET status=${completion ? 'complete' : 'failed'},response=${JSON.stringify(completion)}::jsonb WHERE id=${body.requestId}::uuid`,
      sql`UPDATE circuit_ai_budget SET active_request=NULL,lease_until=NULL WHERE singleton AND active_request=${body.requestId}::uuid`,
    ]);
    return completion ? res.status(200).json(completion) : res.status(502).json({ error: 'generation_failed' });
  } catch {
    return res.status(503).json({ error: 'ai_unavailable' });
  }
}
