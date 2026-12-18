-- CreateEnum
CREATE TYPE "ClientPhotoKind" AS ENUM ('BEFORE', 'AFTER', 'OTHER');

-- AlterTable: nota del servicio (queda en la ficha del cliente)
ALTER TABLE "cuts" ADD COLUMN "note" TEXT;

-- CreateTable
CREATE TABLE "client_profiles" (
    "clientId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "birthDate" TEXT,
    "notes" TEXT,
    "preferences" TEXT,
    "tags" TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_profiles_pkey" PRIMARY KEY ("clientId")
);

-- CreateTable
CREATE TABLE "client_photos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "cutId" TEXT,
    "kind" "ClientPhotoKind" NOT NULL DEFAULT 'OTHER',
    "fileKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "note" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aesthetic_records" (
    "clientId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "allergies" TEXT,
    "previousTreatments" TEXT,
    "contraindications" TEXT,
    "notes" TEXT,
    "updatedByUserId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "aesthetic_records_pkey" PRIMARY KEY ("clientId")
);

-- CreateTable
CREATE TABLE "client_consents" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "treatment" TEXT NOT NULL,
    "signedAt" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_record_settings" (
    "tenantId" TEXT NOT NULL,
    "aestheticEnabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_record_settings_pkey" PRIMARY KEY ("tenantId")
);

-- CreateIndex
CREATE INDEX "client_profiles_tenantId_idx" ON "client_profiles"("tenantId");
CREATE INDEX "client_photos_tenantId_clientId_idx" ON "client_photos"("tenantId", "clientId");
CREATE INDEX "aesthetic_records_tenantId_idx" ON "aesthetic_records"("tenantId");
CREATE INDEX "client_consents_tenantId_clientId_idx" ON "client_consents"("tenantId", "clientId");

-- AddForeignKey
ALTER TABLE "client_profiles" ADD CONSTRAINT "client_profiles_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_profiles" ADD CONSTRAINT "client_profiles_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_photos" ADD CONSTRAINT "client_photos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_photos" ADD CONSTRAINT "client_photos_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_photos" ADD CONSTRAINT "client_photos_cutId_fkey" FOREIGN KEY ("cutId") REFERENCES "cuts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "aesthetic_records" ADD CONSTRAINT "aesthetic_records_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "aesthetic_records" ADD CONSTRAINT "aesthetic_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_consents" ADD CONSTRAINT "client_consents_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_consents" ADD CONSTRAINT "client_consents_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_record_settings" ADD CONSTRAINT "client_record_settings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
