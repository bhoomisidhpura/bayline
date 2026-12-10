import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CountsController } from './counts.controller.js';
import { CountsService } from './counts.service.js';

@Module({
  imports: [InventoryModule],
  controllers: [CountsController],
  providers: [CountsService],
})
export class CountsModule {}
