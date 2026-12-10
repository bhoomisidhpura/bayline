import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import { CountsModule } from './counts/counts.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { HealthController } from './health/health.controller.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { ItemsModule } from './items/items.module.js';
import { LocationsModule } from './locations/locations.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PackingModule } from './packing/packing.module.js';
import { PickingModule } from './picking/picking.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PutawayModule } from './putaway/putaway.module.js';
import { ReceivingModule } from './receiving/receiving.module.js';
import { ShippingModule } from './shipping/shipping.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env', '.env'],
    }),
    PrismaModule,
    AuthModule,
    LocationsModule,
    ItemsModule,
    InventoryModule,
    ReceivingModule,
    PutawayModule,
    OrdersModule,
    PickingModule,
    PackingModule,
    ShippingModule,
    DashboardModule,
    CountsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
