import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';

export const PORTAL = 'http://localhost:5173';
export const CALLBACK = 'http://localhost:3000/api/admin/auth/zoho/callback';
export const ACCOUNTS = 'https://accounts.zoho.com';
export const ADMIN_COOKIE = 'pe_admin_dev';
export const FLOW_COOKIE = 'pe_login_dev';
export const FLOW_LIFETIME = 5 * 60 * 1000;
export const IDLE = 20 * 60 * 1000;
export const MAX_AGE = 8 * 60 * 60 * 1000;

export function secret() {
  return randomBytes(32).toString('base64url');
}

export function digest(text: string) {
  return createHash('sha256').update(text).digest('hex');
}

export function validSecret(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[A-Za-z0-9_-]{43}$/.test(raw);
}

// Solo correo principal: no convertir alias, quitar puntos ni ignorar el sufijo +.
export function corporateEmail(value: unknown): string | null {
  if (
    typeof value !== 'string' ||
    value.length > 254 ||
    /[^\x20-\x7e]/.test(value)
  )
    return null;
  const email = value.trim();
  if (
    !/^(?!\.)(?!.*\.\.)[A-Za-z0-9._+-]{1,64}(?<!\.)@cunlogan\.com$/i.test(email)
  )
    return null;
  return email.toLowerCase();
}

export type Failure =
  | 'mismatch'
  | 'authorization'
  | 'provider'
  | 'identity'
  | 'access'
  | 'attempt'
  | 'unavailable';
export class LoginFailure extends Error {
  constructor(readonly reason: Failure) {
    super(reason);
  }
}

@Injectable()
export class AdminSettings {
  constructor(private readonly env: ConfigService) {}
  // Este bloque solo se habilita en desarrollo. Los secretos de Books no son un fallback.
  local() {
    const read = (key: string) => {
      const value = this.env.get<unknown>(key);
      if (typeof value === 'string') return value.trim();
      return typeof value === 'number' ? String(value) : '';
    };
    const clientId = read('ADMIN_ZOHO_CLIENT_ID');
    const clientSecret = read('ADMIN_ZOHO_CLIENT_SECRET');
    const books = [
      read('ZOHO_CLIENT_ID'),
      read('ZOHO_CLIENT_SECRET'),
      read('ZOHO_REFRESH_TOKEN'),
    ];
    const database = read('DATABASE_URL');
    let localDb = false;
    try {
      const db = new URL(database);
      localDb =
        db.protocol === 'mysql:' &&
        ['localhost', '127.0.0.1'].includes(db.hostname) &&
        (!db.port || db.port === '3306') &&
        db.pathname === '/automatizacion_financiera_zoho' &&
        !db.search &&
        !db.hash;
    } catch {
      localDb = false;
    }
    if (
      !localDb ||
      read('NODE_ENV') !== 'development' ||
      read('ADMIN_PANEL_LOCAL_ENABLED') !== 'true' ||
      read('PORT') !== '3000' ||
      read('API_PREFIX') !== 'api' ||
      read('ADMIN_ZOHO_REDIRECT_URI') !== CALLBACK ||
      read('ADMIN_ZOHO_ALLOWED_DOMAIN') !== 'cunlogan.com' ||
      clientId.length < 12 ||
      clientSecret.length < 16 ||
      clientId === clientSecret ||
      books.includes(clientId) ||
      books.includes(clientSecret)
    ) {
      throw new NotFoundException();
    }
    return { clientId, clientSecret };
  }
}
