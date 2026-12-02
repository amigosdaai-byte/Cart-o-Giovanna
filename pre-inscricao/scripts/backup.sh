#!/usr/bin/env bash
# Backup do D1 (estrutura + dados) para arquivo SQL local, fora do repositório.
# Uso: bash scripts/backup.sh homolog|production
set -euo pipefail
ENV="${1:?informe homolog ou production}"
DB=$([ "$ENV" = production ] && echo ministracoes-db-prod || echo ministracoes-db-homolog)
mkdir -p backups
OUT="backups/${DB}-$(date -u +%Y%m%dT%H%M%SZ).sql"
npx wrangler d1 export "$DB" --remote --env "$ENV" --output "$OUT"
echo "Backup salvo em $OUT — guarde em local seguro e criptografado (contém dados pessoais)."
