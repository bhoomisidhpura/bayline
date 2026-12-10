-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('OPEN', 'SHIPPED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "MovementType" ADD VALUE 'SHIPMENT';

-- AlterTable
ALTER TABLE "cartons" ADD COLUMN     "loaded_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "sales_orders" ADD COLUMN     "shipment_id" UUID;

-- CreateTable
CREATE TABLE "carriers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carriers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "carrier_id" UUID NOT NULL,
    "dock_id" UUID NOT NULL,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'OPEN',
    "tracking_ref" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shipped_at" TIMESTAMP(3),
    "shipped_by_id" UUID,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "carriers_tenant_id_code_key" ON "carriers"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "shipments_tenant_id_status_idx" ON "shipments"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_tenant_id_number_key" ON "shipments"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "sales_orders_shipment_id_idx" ON "sales_orders"("shipment_id");

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_carrier_id_fkey" FOREIGN KEY ("carrier_id") REFERENCES "carriers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_dock_id_fkey" FOREIGN KEY ("dock_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_shipped_by_id_fkey" FOREIGN KEY ("shipped_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A dock door can have only one open shipment at a time.
CREATE UNIQUE INDEX "shipments_one_open_per_dock" ON "shipments" ("dock_id") WHERE "status" = 'OPEN';
