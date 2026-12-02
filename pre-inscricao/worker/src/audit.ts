import type { AuthUser, Env } from './types';
import { nowIso, uuid } from './util';

/** Registro de auditoria. Nunca incluir relatos, justificativas, observações, tokens ou credenciais em `details`. */
export async function audit(env: Env, user: AuthUser | null, action: string, entity?: string, entityId?: string, details?: Record<string, unknown>) {
  await env.DB.prepare('INSERT INTO audit_logs (id, user_email, action, entity, entity_id, details, created_at) VALUES (?,?,?,?,?,?,?)')
    .bind(uuid(), user?.email ?? 'sistema', action, entity ?? null, entityId ?? null, details ? JSON.stringify(details) : null, nowIso()).run();
}
