-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'PICKED';

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "order_line_id" UUID,
ADD COLUMN     "sales_order_id" UUID;

-- CreateIndex
CREATE INDEX "tasks_sales_order_id_idx" ON "tasks"("sales_order_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_sales_order_id_fkey" FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "sales_order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
