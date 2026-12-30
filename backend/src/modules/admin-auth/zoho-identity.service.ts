import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { JWTVerifyGetKey } from 'jose';
import {
  ACCOUNTS,
  AdminSettings,
  CALLBACK,
  corporateEmail,
  digest,
  LoginFailure,
} from './admin-settings';

const issuers = [ACCOUNTS, 'accounts.zoho.com'];
export type VerifiedIdentity = { email: string; identityKey: string };

async function responseJson(url: string, options: RequestInit = {}) {
  const response = await fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new LoginFailure('provider');
  const data: unknown = await response.json();
  if (typeof data !== 'object' || !data || Array.isArray(data))
    throw new LoginFailure('provider');
  return data as Record<string, unknown>;
}

@Injectable()
export class ZohoIdentityService {
  private keys?: JWTVerifyGetKey;
  constructor(private readonly settings: AdminSettings) {}

  redirect(state: string, verifier: string) {
    // La política de Zoho decide si corresponde solicitar OneAuth.
    // No pasar el correo en la URL ni confundir consentimiento con autenticación.
    const url = new URL('/oauth/v2/auth', ACCOUNTS);
    url.search = new URLSearchParams({
      client_id: this.settings.local().clientId,
      redirect_uri: CALLBACK,
      response_type: 'code',
      scope: 'openid email',
      access_type: 'online',
      state,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    }).toString();
    return url.toString();
  }

  private async signingKeys(): Promise<JWTVerifyGetKey> {
    if (this.keys) return this.keys;
    // Descubrimiento desde un origen fijo. Ningún parámetro del navegador elige servidor.
    const metadata = await responseJson(
      ACCOUNTS + '/.well-known/openid-configuration',
    );
    if (
      typeof metadata.issuer !== 'string' ||
      !issuers.includes(metadata.issuer) ||
      typeof metadata.jwks_uri !== 'string'
    ) {
      throw new LoginFailure('provider');
    }
    const uri = new URL(metadata.jwks_uri);
    if (uri.origin !== ACCOUNTS || uri.username || uri.password || uri.hash)
      throw new LoginFailure('provider');
    const { createRemoteJWKSet } = await import('jose');
    this.keys = createRemoteJWKSet(uri, { timeoutDuration: 6000 });
    return this.keys;
  }

  async identify(code: string, verifier: string): Promise<VerifiedIdentity> {
    const { clientId, clientSecret } = this.settings.local();
    let step = 'INTERCAMBIO';
    try {
      const data = await responseJson(ACCOUNTS + '/oauth/v2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: CALLBACK,
          client_id: clientId,
          client_secret: clientSecret,
          code_verifier: verifier,
        }),
      });
      step = 'RESPUESTA_TOKEN';
      if (data.error || typeof data.id_token !== 'string')
        throw new LoginFailure('provider');
      // Solo se acepta el ID token obtenido aquí por intercambio directo del código.
      // Nunca devolvemos al navegador tokens de Zoho ni los guardamos.
      const { jwtVerify } = await import('jose');
      step = 'DESCUBRIMIENTO';
      const keys = await this.signingKeys();
      step = 'VERIFICACION_ID_TOKEN';
      const { payload: p } = await jwtVerify(data.id_token, keys, {
        algorithms: ['RS256'],
        issuer: issuers,
        audience: clientId,
        clockTolerance: 15,
        maxTokenAge: '5m',
        requiredClaims: [
          'iat',
          'exp',
          'sub',
          'iss',
          'aud',
          'email',
          'email_verified',
        ],
      });
      step = 'IDENTIDAD_CORPORATIVA';
      const email = corporateEmail(p.email);
      const audience = Array.isArray(p.aud) ? p.aud : [p.aud];
      if (
        audience.length !== 1 ||
        audience[0] !== clientId ||
        (p.azp !== undefined && p.azp !== clientId) ||
        typeof p.sub !== 'string' ||
        !p.sub.trim() ||
        p.sub.length > 255 ||
        p.email_verified !== true ||
        !email ||
        typeof p.email !== 'string' ||
        p.email !== p.email.trim()
      ) {
        throw new LoginFailure('identity');
      }
      return {
        email,
        identityKey: digest(ACCOUNTS + '\0' + p.sub),
      };
    } catch (err) {
      // Solo el nombre de la etapa: nunca el código, token, correo ni respuesta.
      Logger.warn('PANEL: ' + step, 'AccesoZoho');
      if (err instanceof LoginFailure) throw err;
      throw new LoginFailure('provider');
    }
  }
}
