-- The product has no covers (remove-covers): the table goes with its rows. Tracks and their
-- audio are untouched (NOCOV-03); the covers/*.jpg files stay in the bucket (Q2).
-- DropForeignKey
ALTER TABLE "Cover" DROP CONSTRAINT "Cover_trackId_fkey";

-- DropTable
DROP TABLE "Cover";
