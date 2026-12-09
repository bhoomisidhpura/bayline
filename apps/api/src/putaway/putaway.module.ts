import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { PutawayController } from './putaway.controller.js';
import { PutawayService } from './putaway.service.js';

@Module({
  imports: [InventoryModule],
  controllers: [PutawayController],
  providers: [PutawayService],
})
export class PutawayModule {}
