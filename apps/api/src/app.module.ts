import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module.ts';
import { SeedService } from './database/seed.service.ts';
import { AuthModule } from './modules/auth/auth.module.ts';
import { FinanceModule } from './modules/finance/finance.module.ts';
import { GovernanceModule } from './modules/governance/governance.module.ts';
import { OperationsModule } from './modules/operations/operations.module.ts';
import { OrganizationModule } from './modules/organization/organization.module.ts';
import { PlatformModule } from './modules/platform/platform.module.ts';
import { SupplyModule } from './modules/supply/supply.module.ts';

@Module({
  imports: [
    DatabaseModule,
    GovernanceModule,
    AuthModule,
    PlatformModule,
    OrganizationModule,
    OperationsModule,
    SupplyModule,
    FinanceModule,
  ],
  providers: [SeedService],
})
export class AppModule {}
