import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { AdminRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  corporateEmail,
  digest,
  FLOW_LIFETIME,
  IDLE,
  LoginFailure,
  MAX_AGE,
  secret,
  validSecret,
} from './admin-settings';
import { ZohoIdentityService } from './zoho-identity.service';

// La clave de cada intento combina state y la cookie aleatoria PKCE.
// El segundo campo vincula el correo a ese navegador sin persistir el texto.
const attemptKey = (state: string, verifier: string) =>
  digest('panel:v4:attempt\0' + state + '\0' + verifier);
const expectedAccount = (verifier: string, email: string) =>
  digest('panel:v4:account\0' + verifier + '\0' + email);

export interface CurrentAdmin {
  email: string;
  role: AdminRole;
  expiresAt: Date;
}

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly db: PrismaService,
    private readonly zoho: ZohoIdentityService,
  ) {}

  async begin(body: unknown) {
    const email =
      body &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      'email' in body &&
      Object.keys(body).length === 1
        ? corporateEmail(body.email)
        : null;
    if (!email)
      throw new BadRequestException(
        'Ingresa tu correo corporativo de Cunlogan.',
      );
    // No revelar si una cuenta existe o si ha sido invitada antes de autenticarla.
    const verifier = secret();
    const state = secret();
    const url = this.zoho.redirect(state, verifier);
    const now = new Date();
    await this.db.$transaction([
      this.db.adminLoginFlow.deleteMany({ where: { expiresAt: { lte: now } } }),
      this.db.adminSession.deleteMany({
        where: {
          OR: [
            { expiresAt: { lte: now } },
            { lastSeenAt: { lte: new Date(now.getTime() - IDLE) } },
          ],
        },
      }),
      this.db.adminLoginFlow.create({
        data: {
          stateHash: attemptKey(state, verifier),
          browserHash: expectedAccount(verifier, email),
          expiresAt: new Date(now.getTime() + FLOW_LIFETIME),
        },
      }),
    ]);
    return { verifier, url };
  }

  async complete(query: Record<string, unknown>, verifier: string | undefined) {
    if (!validSecret(query.state) || !validSecret(verifier))
      throw new LoginFailure('attempt');
    // Consumir una vez, antes de contactar a Zoho, también si llegan dos callbacks juntos.
    const consumed = await this.db.adminLoginFlow
      .delete({
        where: {
          stateHash: attemptKey(query.state, verifier),
          expiresAt: { gt: new Date() },
        },
        select: { browserHash: true },
      })
      .catch((error: unknown) => {
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'P2025'
        )
          throw new LoginFailure('attempt');
        throw error;
      });
    if (query.error !== undefined) throw new LoginFailure('authorization');
    if (
      typeof query.code !== 'string' ||
      !query.code ||
      query.code.length > 2048
    )
      throw new LoginFailure('attempt');
    const { email, identityKey } = await this.zoho.identify(
      query.code,
      verifier,
    );
    if (consumed.browserHash !== expectedAccount(verifier, email))
      throw new LoginFailure('mismatch');
    const token = secret();
    const tokenHash = digest(token);
    await this.db.$transaction(async (tx) => {
      const now = new Date();
      const user = await tx.adminUser.findUnique({ where: { email } });
      if (!user?.active || user.email !== email)
        throw new LoginFailure('access');
      if (user.identityKey === null) {
        const linked = await tx.adminUser.updateMany({
          where: {
            id: user.id,
            email,
            active: true,
            identityKey: null,
            inviteExpiresAt: { gt: now },
          },
          data: { identityKey, inviteExpiresAt: null },
        });
        if (linked.count !== 1) throw new LoginFailure('access');
      } else if (user.identityKey !== identityKey)
        throw new LoginFailure('access');
      await tx.adminSession.deleteMany({ where: { userId: user.id } });
      await tx.adminSession.create({
        data: {
          tokenHash,
          userId: user.id,
          createdAt: now,
          lastSeenAt: now,
          expiresAt: new Date(now.getTime() + MAX_AGE),
        },
      });
    });
    return token;
  }

  async current(token: string | undefined): Promise<CurrentAdmin> {
    if (!validSecret(token)) throw new UnauthorizedException();
    const tokenHash = digest(token);
    const now = new Date();
    const since = new Date(now.getTime() - IDLE);
    const session = await this.db.adminSession.findUnique({
      where: { tokenHash },
      select: {
        user: {
          select: { email: true, role: true, active: true, identityKey: true },
        },
        expiresAt: true,
        lastSeenAt: true,
      },
    });
    if (!session) throw new UnauthorizedException();
    const { user, expiresAt, lastSeenAt } = session;
    if (
      !user.active ||
      !user.identityKey ||
      lastSeenAt <= since ||
      expiresAt <= now ||
      !user.email.endsWith('@cunlogan.com')
    ) {
      await this.end(token);
      throw new UnauthorizedException();
    }
    const changed = await this.db.adminSession.updateMany({
      where: {
        tokenHash,
        lastSeenAt: { gt: since },
        expiresAt: { gt: now },
        user: {
          is: {
            active: true,
            identityKey: user.identityKey,
            role: user.role,
            email: user.email,
          },
        },
      },
      data: { lastSeenAt: now },
    });
    if (changed.count !== 1) throw new UnauthorizedException();
    return {
      email: user.email,
      role: user.role,
      expiresAt: new Date(Math.min(expiresAt.getTime(), now.getTime() + IDLE)),
    };
  }

  async end(token: string | undefined) {
    if (validSecret(token))
      await this.db.adminSession.deleteMany({
        where: { tokenHash: digest(token) },
      });
  }
}
