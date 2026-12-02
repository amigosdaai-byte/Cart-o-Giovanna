#!/usr/bin/env bash
# Teste de backup e restauração usando D1 local: exporta o banco de testes e restaura num banco novo.
set -euo pipefail
SRC=.wrangler/test-state; DST=.wrangler/restore-test
rm -rf "$DST" && mkdir -p backups
# "d1 export --local" lê o estado padrão (.wrangler/state): usa uma cópia do banco de testes
rm -rf .wrangler/state && cp -r "$SRC" .wrangler/state
npx wrangler d1 export ministracoes-db --local --output backups/restore-test.sql >/dev/null
rm -rf .wrangler/state
npx wrangler d1 execute ministracoes-db --local --persist-to "$DST" --file backups/restore-test.sql >/dev/null
Q="SELECT (SELECT COUNT(*) FROM registrations) r, (SELECT COUNT(*) FROM registration_themes) t, (SELECT COUNT(*) FROM audit_logs) a, (SELECT COUNT(*) FROM consent_records) c"
A=$(npx wrangler d1 execute ministracoes-db --local --persist-to "$SRC" --command "$Q" --json | tr -d ' \n' | grep -o '"results":\[[^]]*\]')
B=$(npx wrangler d1 execute ministracoes-db --local --persist-to "$DST" --command "$Q" --json | tr -d ' \n' | grep -o '"results":\[[^]]*\]')
echo "origem:     $A"; echo "restaurado: $B"
[ "$A" = "$B" ] && echo "RESTAURAÇÃO OK" || { echo "DIVERGÊNCIA"; exit 1; }
