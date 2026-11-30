/*
  Warnings:

  - You are about to drop the column `precioExtraId` on the `extras_cotizacion` table. All the data in the column will be lost.
  - You are about to drop the `precios_extra` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `servicios_inventario` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[detalleId,objetoVersionId]` on the table `extras_cotizacion` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `objetoVersionId` to the `extras_cotizacion` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "extras_cotizacion" DROP CONSTRAINT "extras_cotizacion_precioExtraId_fkey";

-- DropForeignKey
ALTER TABLE "precios_extra" DROP CONSTRAINT "precios_extra_inventarioId_fkey";

-- DropForeignKey
ALTER TABLE "precios_extra" DROP CONSTRAINT "precios_extra_versionServicioId_fkey";

-- DropForeignKey
ALTER TABLE "servicios_inventario" DROP CONSTRAINT "servicios_inventario_inventarioId_fkey";

-- DropForeignKey
ALTER TABLE "servicios_inventario" DROP CONSTRAINT "servicios_inventario_servicioId_fkey";

-- DropIndex
DROP INDEX "extras_cotizacion_detalleId_precioExtraId_key";

-- DropIndex
DROP INDEX "extras_cotizacion_precioExtraId_idx";

-- AlterTable
ALTER TABLE "extras_cotizacion" DROP COLUMN "precioExtraId",
ADD COLUMN     "objetoVersionId" INTEGER NOT NULL;

-- DropTable
DROP TABLE "precios_extra";

-- DropTable
DROP TABLE "servicios_inventario";

-- CreateTable
CREATE TABLE "objetos_version" (
    "id" SERIAL NOT NULL,
    "versionServicioId" INTEGER NOT NULL,
    "inventarioId" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "tipoPrecioExtra" "TipoPrecio",
    "precioExtra" INTEGER,

    CONSTRAINT "objetos_version_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "objetos_version_inventarioId_idx" ON "objetos_version"("inventarioId");

-- CreateIndex
CREATE UNIQUE INDEX "objetos_version_versionServicioId_inventarioId_key" ON "objetos_version"("versionServicioId", "inventarioId");

-- CreateIndex
CREATE INDEX "extras_cotizacion_objetoVersionId_idx" ON "extras_cotizacion"("objetoVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "extras_cotizacion_detalleId_objetoVersionId_key" ON "extras_cotizacion"("detalleId", "objetoVersionId");

-- AddForeignKey
ALTER TABLE "objetos_version" ADD CONSTRAINT "objetos_version_versionServicioId_fkey" FOREIGN KEY ("versionServicioId") REFERENCES "versiones_servicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "objetos_version" ADD CONSTRAINT "objetos_version_inventarioId_fkey" FOREIGN KEY ("inventarioId") REFERENCES "inventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extras_cotizacion" ADD CONSTRAINT "extras_cotizacion_objetoVersionId_fkey" FOREIGN KEY ("objetoVersionId") REFERENCES "objetos_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
