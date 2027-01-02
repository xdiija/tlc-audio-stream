-- CreateTable
CREATE TABLE "EmailToken" (
    "id" VARCHAR NOT NULL,
    "purpose" VARCHAR NOT NULL,
    "userId" VARCHAR NOT NULL,
    "email" VARCHAR NOT NULL,
    "fingerprint" VARCHAR,
    "createdAt" TIMESTAMP(6) NOT NULL,
    "expiresAt" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "EmailToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmailToken_userId_purpose_idx" ON "EmailToken"("userId", "purpose");

-- CreateIndex
CREATE INDEX "EmailToken_expiresAt_idx" ON "EmailToken"("expiresAt");
