// Sobe o Worker real (wrangler dev, D1 local isolado) para testes de integração.
import { spawn, execSync, type ChildProcess } from 'node:child_process';
import { rmSync } from 'node:fs';

const PORT = 8799;
const STATE = '.wrangler/test-state';
let proc: ChildProcess | null = null;

export async function setup() {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/api/health`); if (r) throw new Error(`Porta ${PORT} já está em uso: encerre o servidor anterior.`); } catch (e) { if (String(e).includes('em uso')) throw e; }
  rmSync(STATE, { recursive: true, force: true });
  execSync(`npx wrangler d1 migrations apply ministracoes-db --local --persist-to ${STATE}`, { stdio: 'pipe', env: { ...process.env, CI: '1' } });
  // Catálogo de células fictício (nunca usar dados reais em testes)
  execSync(`npx wrangler d1 execute ministracoes-db --local --persist-to ${STATE} --file tests/fixtures/seed.sql`, { stdio: 'pipe' });
  proc = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--persist-to', STATE, '--ip', '127.0.0.1',
    '--var', 'DATA_ENCRYPTION_KEY:AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=', '--var', 'HASH_PEPPER:test-pepper',
    '--var', 'BOOTSTRAP_ADMIN_EMAILS:admin@teste.local'], { stdio: 'pipe', detached: true, env: { ...process.env, CI: '1' } });
  let log = '';
  proc.stdout?.on('data', (d) => (log += d));
  proc.stderr?.on('data', (d) => (log += d));
  (globalThis as any).__wlog = () => log;
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/api/health`); if (r.ok) return; } catch { /* aguardando */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('wrangler dev não iniciou:\n' + log.slice(-2000));
}

export async function teardown() { (await import('node:fs')).writeFileSync('.wrangler/test-dev.log', (globalThis as any).__wlog?.() ?? ''); if (proc?.pid) { try { process.kill(-proc.pid, 'SIGTERM'); } catch { /* já encerrado */ } } }
