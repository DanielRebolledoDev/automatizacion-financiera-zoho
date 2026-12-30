import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AdminAccessGuard } from './admin-access.guard';
import { AdminSettings } from './admin-settings';
import { ZohoIdentityService } from './zoho-identity.service';

@Module({
  controllers: [AdminAuthController],
  providers: [
    AdminAuthService,
    AdminSettings,
    ZohoIdentityService,
    { provide: APP_GUARD, useClass: AdminAccessGuard },
  ],
})
export class AdminAuthModule {}
