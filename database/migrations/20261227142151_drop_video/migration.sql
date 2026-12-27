/*
  Warnings:

  - You are about to drop the `Content` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Movie` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Thumbnail` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `TvShow` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Video` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `episode` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "Movie" DROP CONSTRAINT "FK_a20dc7d8915f1caf6079301b10e";

-- DropForeignKey
ALTER TABLE "Movie" DROP CONSTRAINT "FK_c155b5944bdd1e260a4ae79bc82";

-- DropForeignKey
ALTER TABLE "TvShow" DROP CONSTRAINT "FK_b6ac53aff4b7200e4b01ca43a9c";

-- DropForeignKey
ALTER TABLE "TvShow" DROP CONSTRAINT "FK_e4e17f7e4fbf10e4bcd61aa8e59";

-- DropForeignKey
ALTER TABLE "Video" DROP CONSTRAINT "FK_46efd1060cb7a7c545b06120d14";

-- DropForeignKey
ALTER TABLE "Video" DROP CONSTRAINT "FK_ce049b6bf5d3e5aee0f3dbd8dc0";

-- DropForeignKey
ALTER TABLE "episode" DROP CONSTRAINT "FK_6c57a6d8be1b8001ee31093ee99";

-- DropForeignKey
ALTER TABLE "episode" DROP CONSTRAINT "FK_bc417590af57a49dc42ce4ba038";

-- DropTable
DROP TABLE "Content";

-- DropTable
DROP TABLE "Movie";

-- DropTable
DROP TABLE "Thumbnail";

-- DropTable
DROP TABLE "TvShow";

-- DropTable
DROP TABLE "Video";

-- DropTable
DROP TABLE "episode";

-- DropEnum
DROP TYPE "Content_type_enum";
