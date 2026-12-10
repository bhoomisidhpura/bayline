-- CreateEnum
CREATE TYPE "CountStatus" AS ENUM ('OPEN', 'SUBMITTED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "cycle_counts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "status" "CountStatus" NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "reason_code" TEXT,
    "created_by_id" UUID NOT NULL,
    "completed_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "cycle_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cycle_count_locations" (
    "id" UUID NOT NULL,
    "count_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,

    CONSTRAINT "cycle_count_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cycle_count_lines" (
    "id" UUID NOT NULL,
    "count_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "lot" TEXT NOT NULL DEFAULT '',
    "status" "InventoryStatus" NOT NULL DEFAULT 'AVAILABLE',
    "is_extra" BOOLEAN NOT NULL DEFAULT false,
    "counted_qty" INTEGER,
    "expected_qty" INTEGER,

    CONSTRAINT "cycle_count_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cycle_counts_tenant_id_status_idx" ON "cycle_counts"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "cycle_counts_tenant_id_number_key" ON "cycle_counts"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "cycle_count_locations_location_id_idx" ON "cycle_count_locations"("location_id");

-- CreateIndex
CREATE UNIQUE INDEX "cycle_count_locations_count_id_location_id_key" ON "cycle_count_locations"("count_id", "location_id");

-- CreateIndex
CREATE UNIQUE INDEX "cycle_count_lines_count_id_location_id_item_id_lot_status_key" ON "cycle_count_lines"("count_id", "location_id", "item_id", "lot", "status");

-- AddForeignKey
ALTER TABLE "cycle_counts" ADD CONSTRAINT "cycle_counts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_counts" ADD CONSTRAINT "cycle_counts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_counts" ADD CONSTRAINT "cycle_counts_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_count_locations" ADD CONSTRAINT "cycle_count_locations_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "cycle_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_count_locations" ADD CONSTRAINT "cycle_count_locations_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_count_lines" ADD CONSTRAINT "cycle_count_lines_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "cycle_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_count_lines" ADD CONSTRAINT "cycle_count_lines_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_count_lines" ADD CONSTRAINT "cycle_count_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Counted and expected quantities can never be negative.
ALTER TABLE "cycle_count_lines"
  ADD CONSTRAINT "count_lines_qty_valid"
  CHECK (("counted_qty" IS NULL OR "counted_qty" >= 0) AND ("expected_qty" IS NULL OR "expected_qty" >= 0));
