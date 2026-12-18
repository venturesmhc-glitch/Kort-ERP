-- AlterEnum
ALTER TYPE "TreasuryEntrySource" ADD VALUE 'COMMISSION';

-- CreateTable
CREATE TABLE "commission_profiles" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "barberoId" TEXT NOT NULL,
    "servicePercentBps" INTEGER NOT NULL DEFAULT 0,
    "productPercentBps" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "commission_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_exceptions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "barberoId" TEXT NOT NULL,
    "tipoCorteId" TEXT NOT NULL,
    "percentBps" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "commission_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "liquidations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "barberoId" TEXT NOT NULL,
    "periodFrom" TEXT NOT NULL,
    "periodTo" TEXT NOT NULL,
    "servicesCount" INTEGER NOT NULL,
    "servicesTotal" INTEGER NOT NULL,
    "servicesCommission" INTEGER NOT NULL,
    "productsCount" INTEGER NOT NULL,
    "productsTotal" INTEGER NOT NULL,
    "productsCommission" INTEGER NOT NULL,
    "tipsTotal" INTEGER NOT NULL,
    "totalToPay" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "liquidations_pkey" PRIMARY KEY ("id")
);

-- AlterTable: propina y comision en cortes (los registros viejos quedan con propina 0)
ALTER TABLE "cuts"
  ADD COLUMN "tipAmount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "tipPaymentMethod" "PaymentMethod",
  ADD COLUMN "commissionAmount" INTEGER,
  ADD COLUMN "liquidationId" TEXT;

-- AlterTable
ALTER TABLE "sales"
  ADD COLUMN "commissionAmount" INTEGER,
  ADD COLUMN "liquidationId" TEXT;

-- AlterTable
ALTER TABLE "treasury_entries" ADD COLUMN "liquidationId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "commission_profiles_barberoId_key" ON "commission_profiles"("barberoId");
CREATE INDEX "commission_profiles_tenantId_idx" ON "commission_profiles"("tenantId");
CREATE UNIQUE INDEX "commission_exceptions_barberoId_tipoCorteId_key" ON "commission_exceptions"("barberoId", "tipoCorteId");
CREATE INDEX "commission_exceptions_tenantId_idx" ON "commission_exceptions"("tenantId");
CREATE INDEX "liquidations_tenantId_barberoId_idx" ON "liquidations"("tenantId", "barberoId");
CREATE INDEX "liquidations_paidAt_idx" ON "liquidations"("paidAt");
CREATE INDEX "cuts_liquidationId_idx" ON "cuts"("liquidationId");
CREATE UNIQUE INDEX "treasury_entries_liquidationId_key" ON "treasury_entries"("liquidationId");

-- AddForeignKey
ALTER TABLE "commission_profiles" ADD CONSTRAINT "commission_profiles_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "commission_profiles" ADD CONSTRAINT "commission_profiles_barberoId_fkey" FOREIGN KEY ("barberoId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "commission_exceptions" ADD CONSTRAINT "commission_exceptions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "commission_exceptions" ADD CONSTRAINT "commission_exceptions_barberoId_fkey" FOREIGN KEY ("barberoId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "commission_exceptions" ADD CONSTRAINT "commission_exceptions_tipoCorteId_fkey" FOREIGN KEY ("tipoCorteId") REFERENCES "parameter_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "liquidations" ADD CONSTRAINT "liquidations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "liquidations" ADD CONSTRAINT "liquidations_barberoId_fkey" FOREIGN KEY ("barberoId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cuts" ADD CONSTRAINT "cuts_liquidationId_fkey" FOREIGN KEY ("liquidationId") REFERENCES "liquidations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sales" ADD CONSTRAINT "sales_liquidationId_fkey" FOREIGN KEY ("liquidationId") REFERENCES "liquidations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "treasury_entries" ADD CONSTRAINT "treasury_entries_liquidationId_fkey" FOREIGN KEY ("liquidationId") REFERENCES "liquidations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
