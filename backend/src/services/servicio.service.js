import { prisma } from '../config/prisma.js';
import { fechaActual } from '../utils/fecha.js';
import * as tipoServicioService from './tipoServicio.service.js';

export const INCLUIR_SERVICIO = {
  tipoServicio: { select: { id: true, nombre: true, activo: true } },
  versiones: {
    where: { estado: 'activo' },
    orderBy: { vigenciaDesde: 'desc' },
    take: 1
  }
};

// El servicio con los objetos del inventario que incluye y los precios extra de su versión activa.
// Lo usan las pantallas de servicios, cambios de precio y cotizar; las solicitudes y las cotizaciones
// guardadas siguen usando INCLUIR_SERVICIO
export const INCLUIR_CON_INVENTARIO = {
  ...INCLUIR_SERVICIO,
  versiones: {
    ...INCLUIR_SERVICIO.versiones,
    include: { preciosExtra: { select: { id: true, inventarioId: true, tipoPrecio: true, precio: true } } }
  },
  inventario: {
    include: { inventario: { select: { nombre: true, categoria: true, stock: true, reutilizable: true } } },
    orderBy: { inventario: { nombre: 'asc' } }
  }
};

// El precio, su modalidad y su vigencia pertenecen a la versión activa.
// Con INCLUIR_CON_INVENTARIO cada objeto de incluye trae su precio extra (o null si no tiene)
export function aRespuesta(servicio) {
  const [version] = servicio.versiones || [];
  const { versiones, inventario, ...datosServicio } = servicio;
  const { preciosExtra = [], ...versionActiva } = version || {};
  const extraDe = new Map(preciosExtra.map(({ inventarioId, tipoPrecio, precio }) => [inventarioId, { tipoPrecio, precio }]));
  return {
    ...datosServicio,
    versionActiva: version ? versionActiva : null,
    ...(inventario && {
      incluye: inventario.map(({ inventarioId, cantidad, inventario: objeto }) => ({
        inventarioId,
        cantidad,
        ...objeto,
        precioExtra: extraDe.get(inventarioId) || null
      }))
    })
  };
}

export async function listar({ tipoServicioId, incluirInactivos = false } = {}) {
  const servicios = await prisma.servicio.findMany({
    where: {
      tipoServicioId: tipoServicioId || undefined,
      activo: incluirInactivos ? undefined : true,
      versiones: { some: { estado: 'activo' } }
    },
    include: INCLUIR_CON_INVENTARIO,
    orderBy: { nombre: 'asc' }
  });
  return servicios.map(aRespuesta);
}

async function obtenerModeloPorId(id) {
  const servicio = await prisma.servicio.findFirst({
    where: {
      id,
      versiones: { some: { estado: 'activo' } }
    },
    include: INCLUIR_CON_INVENTARIO
  });
  if (!servicio) throw Object.assign(new Error('Servicio no encontrado.'), { status: 404 });
  return servicio;
}

export async function obtenerPorId(id) {
  return aRespuesta(await obtenerModeloPorId(id));
}

async function asegurarTipoDisponible(tipoServicioId) {
  const tipo = await tipoServicioService.obtenerPorId(tipoServicioId);
  if (!tipo.activo) {
    throw Object.assign(new Error('El tipo de servicio seleccionado está inactivo.'), {
      status: 409,
      detalles: { errores: { tipoServicioId: 'Selecciona un tipo de servicio activo.' } }
    });
  }
}

// Que cada objeto exista y no se pida más de lo que hay en stock
async function asegurarObjetos(items) {
  const objetos = await prisma.inventario.findMany({ where: { id: { in: items.map((item) => item.inventarioId) } } });
  const porId = new Map(objetos.map((objeto) => [objeto.id, objeto]));
  for (const { inventarioId, cantidad } of items) {
    const objeto = porId.get(inventarioId);
    let error = null;
    if (!objeto) error = 'Uno de los objetos ya no está en el inventario.';
    else if (cantidad > objeto.stock) error = `De «${objeto.nombre}» hay ${objeto.stock} en stock.`;
    if (error) {
      throw Object.assign(new Error('Revisa los datos del servicio.'), { status: 400, detalles: { errores: { items: error } } });
    }
  }
}

const conServicio = (items, servicioId) => items.map((item) => ({ ...item, servicioId }));

export async function crear(datos) {
  await asegurarTipoDisponible(datos.tipoServicioId);
  const { tipoPrecio, precio, items, ...datosServicio } = datos;
  await asegurarObjetos(items);
  const vigenciaDesde = fechaActual();

  // Un servicio nuevo queda vigente al crearlo (RF-06), así que sus precios extra van directo a su primera versión
  const servicio = await prisma.$transaction(async (transaction) => {
    const creado = await transaction.servicio.create({ data: datosServicio });
    const version = await transaction.versionServicio.create({
      data: { servicioId: creado.id, tipoPrecio, precio, estado: 'activo', vigenciaDesde }
    });
    await transaction.servicioInventario.createMany({
      data: items.map(({ inventarioId, cantidad }) => ({ inventarioId, cantidad, servicioId: creado.id }))
    });
    await transaction.precioExtra.createMany({
      data: items.filter((item) => item.precioExtra)
        .map(({ inventarioId, precioExtra }) => ({ ...precioExtra, inventarioId, versionServicioId: version.id }))
    });
    return transaction.servicio.findUnique({
      where: { id: creado.id },
      include: INCLUIR_CON_INVENTARIO
    });
  });

  return aRespuesta(servicio);
}

// Si vienen items, reemplazan la lista de objetos incluidos; si no, no se tocan
export async function actualizar(id, { items, ...datos }) {
  await obtenerModeloPorId(id);
  await asegurarTipoDisponible(datos.tipoServicioId);
  if (items) await asegurarObjetos(items);

  const servicio = await prisma.$transaction(async (transaction) => {
    await transaction.servicio.update({ where: { id }, data: datos });
    if (items) {
      await transaction.servicioInventario.deleteMany({ where: { servicioId: id } });
      await transaction.servicioInventario.createMany({ data: conServicio(items, id) });
    }
    return transaction.servicio.findUnique({ where: { id }, include: INCLUIR_CON_INVENTARIO });
  });
  return aRespuesta(servicio);
}

// Inactivo no se puede agregar a solicitudes ni usar en cotizaciones nuevas.
// Las cotizaciones ya creadas no cambian
export async function cambiarEstado(id, activo) {
  const actual = await obtenerModeloPorId(id);
  if (actual.activo === activo) {
    throw Object.assign(new Error(activo ? 'El servicio ya está activo.' : 'El servicio ya está inactivo.'), {
      status: 409
    });
  }
  // Reactivarlo solo sirve si su tipo sigue activo
  if (activo) await asegurarTipoDisponible(actual.tipoServicioId);
  const servicio = await prisma.servicio.update({
    where: { id },
    data: { activo },
    include: INCLUIR_CON_INVENTARIO
  });
  return aRespuesta(servicio);
}
