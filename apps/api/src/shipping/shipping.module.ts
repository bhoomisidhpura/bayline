import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ShippingController } from './shipping.controller.js';
import { ShippingService } from './shipping.service.js';

@Module({
  imports: [InventoryModule],
  controllers: [ShippingController],
  providers: [ShippingService],
})
export class ShippingModule {}
