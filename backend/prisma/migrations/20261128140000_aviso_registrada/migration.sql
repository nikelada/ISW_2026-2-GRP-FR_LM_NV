-- AlterTable
ALTER TABLE "solicitudes" ADD COLUMN     "registroAvisado" BOOLEAN NOT NULL DEFAULT false;

-- A las que ya estaban registradas no se les avisa
UPDATE "solicitudes" SET "registroAvisado" = true WHERE "estado" <> 'pendiente';
