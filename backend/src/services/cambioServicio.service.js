import { prisma } from '../config/prisma.js';
import { fechaActual } from '../utils/fecha.js';
import { devolverPorCambioDePrecio } from './cotizacion.service.js';
import * as servicioService from './servicio.service.js';

const ESTADOS = ['pendiente', 'aprobado', 'rechazado'];
// El servicio viene con sus objetos y precios extra vigentes, para comparar con lo propuesto
const INCLUIR_CAMBIO = {
  servicio: { include: servicioService.INCLUIR_CON_INVENTARIO },
  preciosExtra: { include: { inventario: { select: { nombre: true } } }, orderBy: { inventario: { nombre: 'asc' } } }
};

function aRespuesta({ preciosExtra, ...cambio }) {
  return {
    ...cambio,
    servicio: servicioService.aRespuesta(cambio.servicio),
    preciosExtra: preciosExtra.map(({ inventarioId, tipoPrecio, precio, inventario }) => ({ inventarioId, nombre: inventario.nombre, tipoPrecio, precio }))
  };
}

const igualPrecio = (a, b) => a.tipoPrecio === b.tipoPrecio && a.precio === b.precio;

export async function listar({ estado } = {}) {
  if (estado && !ESTADOS.includes(estado)) {
    throw Object.assign(new Error('Estado de cambio de servicio inválido.'), { status: 400 });
  }
  const cambios = await prisma.cambioServicio.findMany({
    where: { estado: estado || undefined },
    include: INCLUIR_CAMBIO,
    orderBy: { id: 'desc' }
  });
  return cambios.map(aRespuesta);
}

export async function obtenerPorId(id) {
  const cambio = await prisma.cambioServicio.findUnique({
    where: { id },
    include: INCLUIR_CAMBIO
  });
  if (!cambio) throw Object.assign(new Error('Cambio de servicio no encontrado.'), { status: 404 });
  return aRespuesta(cambio);
}

export async function crear(servicioId, datos) {
  const servicio = await servicioService.obtenerPorId(servicioId);
  if (!servicio.activo) {
    throw Object.assign(new Error('No se pueden solicitar cambios para un servicio inactivo.'), { status: 409 });
  }
  if (!servicio.versionActiva) {
    throw Object.assign(new Error('El servicio no tiene una versión de precio activa.'), { status: 409 });
  }

  const tipoPrecioNuevo = datos.tipoPrecio ?? servicio.versionActiva.tipoPrecio;
  const precioNuevo = datos.precio ?? servicio.versionActiva.precio;

  // Solo se pone precio extra a objetos que incluye el servicio; se guardan solo los que cambian
  const objetos = new Map(servicio.incluye.map((objeto) => [objeto.inventarioId, objeto]));
  const ajenos = (datos.preciosExtra ?? []).filter((extra) => !objetos.has(extra.inventarioId));
  if (ajenos.length) {
    throw Object.assign(new Error('Revisa los datos del cambio.'), {
      status: 400,
      detalles: { errores: { preciosExtra: 'Solo se puede poner precio extra a los objetos que incluye el servicio.' } }
    });
  }
  const preciosExtra = (datos.preciosExtra ?? []).filter((extra) => {
    const actual = objetos.get(extra.inventarioId).precioExtra;
    return !actual || !igualPrecio(actual, extra);
  });

  if (
    tipoPrecioNuevo === servicio.versionActiva.tipoPrecio &&
    precioNuevo === servicio.versionActiva.precio &&
    !preciosExtra.length
  ) {
    throw Object.assign(new Error('Los precios propuestos son iguales a los de la versión activa.'), {
      status: 409
    });
  }

  const pendiente = await prisma.cambioServicio.findFirst({
    where: { servicioId, estado: 'pendiente' }
  });
  if (pendiente) {
    throw Object.assign(new Error('El servicio ya tiene un cambio pendiente de revisión.'), { status: 409 });
  }

  const cambio = await prisma.cambioServicio.create({
    data: { servicioId, tipoPrecioNuevo, precioNuevo, preciosExtra: { create: preciosExtra } },
    include: INCLUIR_CAMBIO
  });
  return aRespuesta(cambio);
}

// Al aprobar, las cotizaciones no aceptadas que tienen el servicio vuelven a Producción y Comercial
// (ver devolverPorCambioDePrecio); la respuesta indica cuántas en `cotizacionesDevueltas`.
export async function aprobar(id, usuario) {
  const { cambioAprobado, cotizacionesDevueltas } = await prisma.$transaction(async (transaction) => {
    const cambio = await transaction.cambioServicio.findUnique({
      where: { id },
      include: { servicio: { select: { activo: true, nombre: true } }, preciosExtra: true }
    });
    if (!cambio) throw Object.assign(new Error('Cambio de servicio no encontrado.'), { status: 404 });
    if (cambio.estado !== 'pendiente') {
      throw Object.assign(new Error('Solo se pueden aprobar cambios pendientes.'), { status: 409 });
    }
    if (!cambio.servicio.activo) {
      throw Object.assign(new Error('No se puede aprobar un cambio para un servicio inactivo.'), { status: 409 });
    }

    const versionActiva = await transaction.versionServicio.findFirst({
      where: { servicioId: cambio.servicioId, estado: 'activo' },
      orderBy: { vigenciaDesde: 'desc' },
      include: { preciosExtra: true }
    });
    if (!versionActiva) {
      throw Object.assign(new Error('El servicio no tiene una versión de precio activa.'), { status: 409 });
    }

    const hoy = fechaActual();
    await transaction.versionServicio.update({
      where: { id: versionActiva.id },
      data: { estado: 'inactivo', vigenciaHasta: hoy }
    });
    const nueva = await transaction.versionServicio.create({
      data: {
        servicioId: cambio.servicioId,
        tipoPrecio: cambio.tipoPrecioNuevo,
        precio: cambio.precioNuevo,
        estado: 'activo',
        vigenciaDesde: hoy
      }
    });
    // La versión nueva parte con los precios extra vigentes y el cambio reemplaza o agrega los suyos
    const preciosExtra = new Map(versionActiva.preciosExtra.map(({ inventarioId, tipoPrecio, precio }) => [inventarioId, { tipoPrecio, precio }]));
    for (const { inventarioId, tipoPrecio, precio } of cambio.preciosExtra) preciosExtra.set(inventarioId, { tipoPrecio, precio });
    await transaction.precioExtra.createMany({
      data: [...preciosExtra].map(([inventarioId, precioExtra]) => ({ ...precioExtra, inventarioId, versionServicioId: nueva.id }))
    });

    const devueltas = await devolverPorCambioDePrecio(transaction, {
      servicioId: cambio.servicioId,
      nombre: cambio.servicio.nombre,
      anterior: versionActiva,
      nueva,
      usuario
    });

    const aprobado = await transaction.cambioServicio.update({
      where: { id },
      data: { estado: 'aprobado' },
      include: INCLUIR_CAMBIO
    });
    return { cambioAprobado: aprobado, cotizacionesDevueltas: devueltas };
  });
  return { ...aRespuesta(cambioAprobado), cotizacionesDevueltas };
}

export async function rechazar(id) {
  const cambio = await obtenerPorId(id);
  if (cambio.estado !== 'pendiente') {
    throw Object.assign(new Error('Solo se pueden rechazar cambios pendientes.'), { status: 409 });
  }
  const cambioRechazado = await prisma.cambioServicio.update({
    where: { id },
    data: { estado: 'rechazado' },
    include: INCLUIR_CAMBIO
  });
  return aRespuesta(cambioRechazado);
}
