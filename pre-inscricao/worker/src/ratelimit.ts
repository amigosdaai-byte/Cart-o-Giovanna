import type { Env } from './types';
import { HttpError } from './util';

/** Rate limit simples por janela fixa, persistido no D1 (gratuito). */
export async function rateLimit(env: Env, key: string, limit: number, windowSec: number) {
  const now = Math.floor(Date.now() / 1000);
  const win = Math.floor(now / windowSec);
  const bucket = `${key}:${win}`;
  const row = await env.DB.prepare(
    'INSERT INTO rate_limits (bucket, count, expires_at) VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET count = count + 1 RETURNING count',
  ).bind(bucket, (win + 1) * windowSec).first<{ count: number }>();
  if (row && row.count > limit) throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
}

export async function cleanupRateLimits(env: Env) {
  await env.DB.prepare('DELETE FROM rate_limits WHERE expires_at < ?').bind(Math.floor(Date.now() / 1000)).run();
}
