-- Every existing track has no owner: they are deleted (AD-003, OWN-02). Their Audio and Cover rows
-- go with them (ON DELETE CASCADE); their files stay in the bucket (Q12).
DELETE FROM "Track";

-- AlterTable
ALTER TABLE "Track" ADD COLUMN     "userId" UUID NOT NULL;

-- CreateIndex
CREATE INDEX "Track_userId_createdAt_id_idx" ON "Track"("userId", "createdAt" DESC, "id" DESC);

-- AddForeignKey
ALTER TABLE "Track" ADD CONSTRAINT "Track_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
