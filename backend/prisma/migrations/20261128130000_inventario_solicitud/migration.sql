-- CreateTable
CREATE TABLE "solicitudes_inventario" (
    "id" SERIAL NOT NULL,
    "solicitudId" INTEGER NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "cantidad" INTEGER NOT NULL,

    CONSTRAINT "solicitudes_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "solicitudes_inventario_solicitudId_idx" ON "solicitudes_inventario"("solicitudId");

-- AddForeignKey
ALTER TABLE "solicitudes_inventario" ADD CONSTRAINT "solicitudes_inventario_solicitudId_fkey" FOREIGN KEY ("solicitudId") REFERENCES "solicitudes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Las solicitudes que ya existen parten con lo que incluye hoy su tipo de evento
INSERT INTO "solicitudes_inventario" ("solicitudId", "nombre", "cantidad")
SELECT s."id", i."nombre", ti."cantidad"
FROM "solicitudes" s
JOIN "tipos_evento" t ON t."nombre" = s."tipoEvento"
JOIN "tipos_evento_inventario" ti ON ti."tipoEventoId" = t."id"
JOIN "inventario" i ON i."id" = ti."inventarioId";
