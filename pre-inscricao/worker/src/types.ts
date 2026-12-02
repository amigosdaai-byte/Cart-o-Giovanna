export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ENVIRONMENT: 'development' | 'homolog' | 'production';
  /** 'access' (Cloudflare Access) em homolog/produção; 'dev' somente em development/testes */
  AUTH_MODE: 'access' | 'dev';
  ACCESS_TEAM_DOMAIN?: string; // ex.: minhaorg.cloudflareaccess.com
  ACCESS_AUD?: string;         // Application Audience (AUD) tag
  BOOTSTRAP_ADMIN_EMAILS?: string; // lista separada por vírgula
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;   // secret
  DATA_ENCRYPTION_KEY: string; // secret, base64 de 32 bytes
  HASH_PEPPER: string;         // secret, para hash de IP/telefone em logs
  CELULA_IN_SPREADSHEET_ID?: string;
  GOOGLE_SERVICE_ACCOUNT_JSON?: string; // secret
}

export type Role = 'admin' | 'analise' | 'organizacao' | 'visualizador';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  permissions: Set<string>;
  canReadJustifications: boolean;
  canExportSensitive: boolean;
}
