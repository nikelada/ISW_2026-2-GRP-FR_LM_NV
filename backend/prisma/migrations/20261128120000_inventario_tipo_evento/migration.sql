-- CreateTable
CREATE TABLE "tipos_evento_inventario" (
    "tipoEventoId" INTEGER NOT NULL,
    "inventarioId" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,

    CONSTRAINT "tipos_evento_inventario_pkey" PRIMARY KEY ("tipoEventoId","inventarioId"),
    CONSTRAINT "tipos_evento_inventario_cantidad_check" CHECK ("cantidad" > 0)
);

-- CreateIndex
CREATE INDEX "tipos_evento_inventario_inventarioId_idx" ON "tipos_evento_inventario"("inventarioId");

-- AddForeignKey
ALTER TABLE "tipos_evento_inventario" ADD CONSTRAINT "tipos_evento_inventario_tipoEventoId_fkey" FOREIGN KEY ("tipoEventoId") REFERENCES "tipos_evento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tipos_evento_inventario" ADD CONSTRAINT "tipos_evento_inventario_inventarioId_fkey" FOREIGN KEY ("inventarioId") REFERENCES "inventario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
