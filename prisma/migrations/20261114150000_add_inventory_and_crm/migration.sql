-- Add optional lifecycle state without backfilling or rewriting existing inventory.
ALTER TABLE "Car" ADD COLUMN "status" TEXT;
ALTER TABLE "Car"
ADD CONSTRAINT "Car_status_check"
CHECK ("status" IS NULL OR "status" IN ('available', 'reserved', 'sold', 'archived'));
CREATE INDEX "Car_status_idx" ON "Car"("status");

ALTER TABLE "Lead"
ADD COLUMN "source" TEXT NOT NULL DEFAULT 'website',
ADD COLUMN "archivedAt" TIMESTAMP(3),
ADD COLUMN "assignedAdminId" TEXT;
ALTER TABLE "Lead"
ADD CONSTRAINT "Lead_source_check"
CHECK ("source" IN ('website', 'vehicle_detail_page', 'whatsapp', 'phone', 'manual'));
CREATE INDEX "Lead_assignedAdminId_status_idx" ON "Lead"("assignedAdminId", "status");
CREATE INDEX "Lead_archivedAt_createdAt_idx" ON "Lead"("archivedAt", "createdAt");
ALTER TABLE "Lead"
ADD CONSTRAINT "Lead_assignedAdminId_fkey"
FOREIGN KEY ("assignedAdminId") REFERENCES "Admin"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "LeadFollowUp" (
  "id" TEXT NOT NULL,
  "leadId" TEXT NOT NULL,
  "assignedAdminId" TEXT,
  "dueAt" TIMESTAMP(3),
  "note" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'pending',
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LeadFollowUp_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LeadFollowUp_status_check"
    CHECK ("status" IN ('pending', 'completed', 'cancelled')),
  CONSTRAINT "LeadFollowUp_leadId_fkey"
    FOREIGN KEY ("leadId") REFERENCES "Lead"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "LeadFollowUp_assignedAdminId_fkey"
    FOREIGN KEY ("assignedAdminId") REFERENCES "Admin"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "LeadFollowUp_leadId_status_dueAt_idx"
ON "LeadFollowUp"("leadId", "status", "dueAt");
CREATE INDEX "LeadFollowUp_assignedAdminId_status_dueAt_idx"
ON "LeadFollowUp"("assignedAdminId", "status", "dueAt");

CREATE TABLE "LeadActivity" (
  "id" TEXT NOT NULL,
  "leadId" TEXT NOT NULL,
  "actorId" TEXT,
  "action" TEXT NOT NULL,
  "detail" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LeadActivity_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LeadActivity_leadId_fkey"
    FOREIGN KEY ("leadId") REFERENCES "Lead"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "LeadActivity_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "Admin"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "LeadActivity_leadId_createdAt_idx"
ON "LeadActivity"("leadId", "createdAt");

CREATE TABLE "AdminActivity" (
  "id" TEXT NOT NULL,
  "adminId" TEXT,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminActivity_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AdminActivity_adminId_fkey"
    FOREIGN KEY ("adminId") REFERENCES "Admin"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "AdminActivity_createdAt_idx" ON "AdminActivity"("createdAt");
CREATE INDEX "AdminActivity_entityType_entityId_createdAt_idx"
ON "AdminActivity"("entityType", "entityId", "createdAt");
