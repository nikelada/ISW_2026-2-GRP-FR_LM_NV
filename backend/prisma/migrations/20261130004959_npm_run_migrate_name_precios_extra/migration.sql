-- CreateTable
CREATE TABLE "precios_extra" (
    "id" SERIAL NOT NULL,
    "versionServicioId" INTEGER NOT NULL,
    "inventarioId" INTEGER NOT NULL,
    "tipoPrecio" "TipoPrecio" NOT NULL,
    "precio" INTEGER NOT NULL,

    CONSTRAINT "precios_extra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cambios_precio_extra" (
    "cambioServicioId" INTEGER NOT NULL,
    "inventarioId" INTEGER NOT NULL,
    "tipoPrecio" "TipoPrecio" NOT NULL,
    "precio" INTEGER NOT NULL,

    CONSTRAINT "cambios_precio_extra_pkey" PRIMARY KEY ("cambioServicioId","inventarioId")
);

-- CreateTable
CREATE TABLE "extras_cotizacion" (
    "id" SERIAL NOT NULL,
    "detalleId" INTEGER NOT NULL,
    "precioExtraId" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,

    CONSTRAINT "extras_cotizacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "precios_extra_inventarioId_idx" ON "precios_extra"("inventarioId");

-- CreateIndex
CREATE UNIQUE INDEX "precios_extra_versionServicioId_inventarioId_key" ON "precios_extra"("versionServicioId", "inventarioId");

-- CreateIndex
CREATE INDEX "cambios_precio_extra_inventarioId_idx" ON "cambios_precio_extra"("inventarioId");

-- CreateIndex
CREATE INDEX "extras_cotizacion_precioExtraId_idx" ON "extras_cotizacion"("precioExtraId");

-- CreateIndex
CREATE UNIQUE INDEX "extras_cotizacion_detalleId_precioExtraId_key" ON "extras_cotizacion"("detalleId", "precioExtraId");

-- AddForeignKey
ALTER TABLE "precios_extra" ADD CONSTRAINT "precios_extra_versionServicioId_fkey" FOREIGN KEY ("versionServicioId") REFERENCES "versiones_servicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "precios_extra" ADD CONSTRAINT "precios_extra_inventarioId_fkey" FOREIGN KEY ("inventarioId") REFERENCES "inventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambios_precio_extra" ADD CONSTRAINT "cambios_precio_extra_cambioServicioId_fkey" FOREIGN KEY ("cambioServicioId") REFERENCES "cambios_servicio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambios_precio_extra" ADD CONSTRAINT "cambios_precio_extra_inventarioId_fkey" FOREIGN KEY ("inventarioId") REFERENCES "inventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extras_cotizacion" ADD CONSTRAINT "extras_cotizacion_detalleId_fkey" FOREIGN KEY ("detalleId") REFERENCES "detalles_cotizacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extras_cotizacion" ADD CONSTRAINT "extras_cotizacion_precioExtraId_fkey" FOREIGN KEY ("precioExtraId") REFERENCES "precios_extra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
