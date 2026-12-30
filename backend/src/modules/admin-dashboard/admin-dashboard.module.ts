import { Module } from '@nestjs/common';
import { AdminDashboardController } from './admin-dashboard.controller';
import { AdminDashboardService } from './admin-dashboard.service';

import { AdminRecordsController } from './admin-records.controller';
import { AdminRecordsService } from './admin-records.service';

@Module({
  controllers: [AdminDashboardController, AdminRecordsController],
  providers: [AdminDashboardService, AdminRecordsService],
})
export class AdminDashboardModule {}
