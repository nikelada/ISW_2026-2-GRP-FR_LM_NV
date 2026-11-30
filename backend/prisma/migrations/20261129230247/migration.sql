-- CreateTable
CREATE TABLE "servicios_inventario" (
    "servicioId" INTEGER NOT NULL,
    "inventarioId" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,

    CONSTRAINT "servicios_inventario_pkey" PRIMARY KEY ("servicioId","inventarioId")
);

-- CreateIndex
CREATE INDEX "servicios_inventario_inventarioId_idx" ON "servicios_inventario"("inventarioId");

-- AddForeignKey
ALTER TABLE "servicios_inventario" ADD CONSTRAINT "servicios_inventario_servicioId_fkey" FOREIGN KEY ("servicioId") REFERENCES "servicios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicios_inventario" ADD CONSTRAINT "servicios_inventario_inventarioId_fkey" FOREIGN KEY ("inventarioId") REFERENCES "inventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
