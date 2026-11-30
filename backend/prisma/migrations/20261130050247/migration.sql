-- DropForeignKey
ALTER TABLE "cambios_precio_extra" DROP CONSTRAINT "cambios_precio_extra_inventarioId_fkey";

-- DropForeignKey
ALTER TABLE "objetos_version" DROP CONSTRAINT "objetos_version_inventarioId_fkey";

-- AlterTable
ALTER TABLE "objetos_version" ADD COLUMN     "nombre" VARCHAR(150),
ALTER COLUMN "inventarioId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "objetos_version" ADD CONSTRAINT "objetos_version_inventarioId_fkey" FOREIGN KEY ("inventarioId") REFERENCES "inventario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambios_precio_extra" ADD CONSTRAINT "cambios_precio_extra_inventarioId_fkey" FOREIGN KEY ("inventarioId") REFERENCES "inventario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
