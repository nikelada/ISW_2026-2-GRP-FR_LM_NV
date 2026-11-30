import { prisma } from '../config/prisma.js';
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
      include: { objetos: { include: { inventario: { select: { nombre: true } } } } }
    });
    if (!versionActiva) {
      throw Object.assign(new Error('El servicio no tiene una versión de precio activa.'), { status: 409 });
    }

    // La versión nueva incluye lo mismo que la vigente (menos los objetos eliminados del inventario); el cambio
    // reemplaza o agrega precios extra (si un objeto se quitó del servicio después de pedir el cambio, su
    // precio extra se ignora)
    const propuestos = new Map(cambio.preciosExtra.map((extra) => [extra.inventarioId, extra]));
    const nueva = await servicioService.crearVersion(transaction, versionActiva, {
      tipoPrecio: cambio.tipoPrecioNuevo,
      precio: cambio.precioNuevo,
      objetos: versionActiva.objetos.filter((objeto) => objeto.inventarioId).map((objeto) => ({
        inventarioId: objeto.inventarioId,
        nombre: servicioService.nombreObjeto(objeto),
        cantidad: objeto.cantidad,
        tipoPrecioExtra: propuestos.get(objeto.inventarioId)?.tipoPrecio ?? objeto.tipoPrecioExtra,
        precioExtra: propuestos.get(objeto.inventarioId)?.precio ?? objeto.precioExtra
      }))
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
