CREATE TABLE "CarStatusHistory" (
  "id" TEXT NOT NULL,
  "carId" TEXT NOT NULL,
  "actorId" TEXT,
  "fromStatus" TEXT,
  "toStatus" TEXT NOT NULL,
  "note" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CarStatusHistory_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CarStatusHistory_fromStatus_check"
    CHECK ("fromStatus" IS NULL OR "fromStatus" IN ('available', 'reserved', 'sold', 'archived')),
  CONSTRAINT "CarStatusHistory_toStatus_check"
    CHECK ("toStatus" IN ('available', 'reserved', 'sold', 'archived')),
  CONSTRAINT "CarStatusHistory_carId_fkey"
    FOREIGN KEY ("carId") REFERENCES "Car"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CarStatusHistory_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "Admin"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "CarStatusHistory_carId_createdAt_idx"
ON "CarStatusHistory"("carId", "createdAt");
CREATE INDEX "CarStatusHistory_actorId_createdAt_idx"
ON "CarStatusHistory"("actorId", "createdAt");
