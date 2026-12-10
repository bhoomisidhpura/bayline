-- AlterTable
ALTER TABLE "sales_order_lines" ADD COLUMN     "packed_qty" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "cartons" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sales_order_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "weight_kg" DECIMAL(10,3) NOT NULL,
    "packed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cartons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carton_lines" (
    "id" UUID NOT NULL,
    "carton_id" UUID NOT NULL,
    "order_line_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "carton_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cartons_tenant_id_created_at_idx" ON "cartons"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "cartons_sales_order_id_number_key" ON "cartons"("sales_order_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "carton_lines_carton_id_order_line_id_key" ON "carton_lines"("carton_id", "order_line_id");

-- AddForeignKey
ALTER TABLE "cartons" ADD CONSTRAINT "cartons_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cartons" ADD CONSTRAINT "cartons_sales_order_id_fkey" FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cartons" ADD CONSTRAINT "cartons_packed_by_id_fkey" FOREIGN KEY ("packed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carton_lines" ADD CONSTRAINT "carton_lines_carton_id_fkey" FOREIGN KEY ("carton_id") REFERENCES "cartons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carton_lines" ADD CONSTRAINT "carton_lines_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "sales_order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A line can never be over-packed or negative.
ALTER TABLE "sales_order_lines"
  ADD CONSTRAINT "so_lines_packed_valid"
  CHECK ("packed_qty" >= 0 AND "packed_qty" <= "ordered_qty");

ALTER TABLE "carton_lines" ADD CONSTRAINT "carton_lines_qty_pos" CHECK ("quantity" > 0);
ALTER TABLE "cartons" ADD CONSTRAINT "cartons_weight_pos" CHECK ("weight_kg" > 0);
