import { randomBytes } from 'node:crypto';
console.log('DATA_ENCRYPTION_KEY=' + randomBytes(32).toString('base64'));
console.log('HASH_PEPPER=' + randomBytes(24).toString('base64'));
