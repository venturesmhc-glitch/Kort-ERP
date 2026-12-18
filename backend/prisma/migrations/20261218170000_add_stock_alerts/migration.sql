-- CreateTable
CREATE TABLE "stock_alert_settings" (
    "tenantId" TEXT NOT NULL,
    "criticalEmailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "dailyDigestEnabled" BOOLEAN NOT NULL DEFAULT true,
    "dailyDigestTime" TEXT NOT NULL DEFAULT '09:00',
    "lastDigestDate" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_alert_settings_pkey" PRIMARY KEY ("tenantId")
);

-- CreateTable
CREATE TABLE "stock_alert_events" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "stock" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifiedAt" TIMESTAMP(3),

    CONSTRAINT "stock_alert_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_alert_events_tenantId_notifiedAt_idx" ON "stock_alert_events"("tenantId", "notifiedAt");

-- AddForeignKey
ALTER TABLE "stock_alert_settings" ADD CONSTRAINT "stock_alert_settings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_alert_events" ADD CONSTRAINT "stock_alert_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_alert_events" ADD CONSTRAINT "stock_alert_events_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
