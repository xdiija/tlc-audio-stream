-- CreateTable
CREATE TABLE "ResetCode" (
    "id" VARCHAR NOT NULL,
    "key" VARCHAR NOT NULL,
    "hash" VARCHAR NOT NULL,
    "linkId" VARCHAR NOT NULL,
    "purpose" VARCHAR,
    "email" VARCHAR NOT NULL,
    "attempts" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(6) NOT NULL,
    "expiresAt" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "ResetCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResetCode_key_idx" ON "ResetCode"("key");

-- CreateIndex
CREATE INDEX "ResetCode_email_purpose_idx" ON "ResetCode"("email", "purpose");

-- CreateIndex
CREATE INDEX "ResetCode_expiresAt_idx" ON "ResetCode"("expiresAt");
