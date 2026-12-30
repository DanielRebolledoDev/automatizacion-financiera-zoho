import type { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import { isValidRut, normalizeRut } from './rut.util';

export function queryRutKey(config: ConfigService) {
  const value = config.get<unknown>('DEBT_QUERY_RUT_KEY');
  const metric = config.get<unknown>('DEBT_QUERY_METRICS_KEY');
  if (
    typeof value !== 'string' ||
    typeof metric !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(value) ||
    !/^[a-f0-9]{64}$/i.test(metric) ||
    value.toLowerCase() === metric.toLowerCase()
  )
    return null;
  return Buffer.from(value, 'hex');
}

type Context = { rutTag: string; outcome: string; dayChile: Date };
function context(row: Context, lookup: string, at: Date) {
  return Buffer.from(
    JSON.stringify([
      'query:v1',
      lookup,
      at.toISOString(),
      row.dayChile.toISOString(),
      row.outcome,
      row.rutTag,
    ]),
  );
}

export function protectQuery(key: Buffer, rut: string, row: Context, at: Date) {
  if (!isValidRut(rut)) throw new Error('RUT inválido.');
  const rutLookup = randomUUID();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(context(row, rutLookup, at));
  const data = Buffer.concat([
    cipher.update(normalizeRut(rut), 'utf8'),
    cipher.final(),
  ]);
  const rutCipher = Buffer.concat([iv, cipher.getAuthTag(), data]).toString(
    'base64url',
  );
  return { rutLookup, rutCipher, queriedAt: at };
}

export function openQuery(
  key: Buffer,
  row: Context & {
    rutLookup: string | null;
    queriedAt: Date | null;
    rutCipher: string | null;
  },
) {
  if (!row.queriedAt || !row.rutLookup || !row.rutCipher) return null;
  try {
    const data = Buffer.from(row.rutCipher, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    decipher.setAAD(context(row, row.rutLookup, row.queriedAt));
    const rut = Buffer.concat([
      decipher.update(data.subarray(28)),
      decipher.final(),
    ]).toString('utf8');
    return isValidRut(rut) && rut === normalizeRut(rut) ? rut : null;
  } catch {
    return null;
  }
}
