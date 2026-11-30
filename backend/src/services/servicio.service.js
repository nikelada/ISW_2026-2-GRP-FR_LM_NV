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

// Los objetos de una versión, con los datos del inventario que se muestran (inventario es null si el objeto
// se eliminó del inventario: la versión lo conserva con su nombre)
export const INCLUIR_OBJETOS = {
  include: { inventario: { select: { nombre: true, categoria: true, stock: true, reutilizable: true } } },
  orderBy: [{ nombre: 'asc' }, { id: 'asc' }]
};

// Nombre de un objeto de la versión: su copia o, en filas anteriores a la copia, el del inventario
export const nombreObjeto = (objeto) => objeto.nombre ?? objeto.inventario?.nombre ?? 'Objeto eliminado';

// El servicio con su versión activa y lo que incluye esa versión (objetos y precios extra).
// Lo usan las pantallas de servicios, cambios de precio y cotizar; las solicitudes siguen usando INCLUIR_SERVICIO
export const INCLUIR_CON_INVENTARIO = {
  ...INCLUIR_SERVICIO,
  versiones: { ...INCLUIR_SERVICIO.versiones, include: { objetos: INCLUIR_OBJETOS } }
};

// Un objeto de la versión: lo incluido y el precio de cada unidad extra (null si no se ofrece como extra).
// eliminado: el objeto ya no está en el inventario (no hay stock ni categoría, y no se puede pedir como extra)
export function aObjeto(objeto) {
  const { inventarioId, cantidad, tipoPrecioExtra, precioExtra, inventario } = objeto;
  return {
    inventarioId,
    cantidad,
    ...inventario,
    nombre: nombreObjeto(objeto),
    eliminado: !inventarioId,
    precioExtra: tipoPrecioExtra ? { tipoPrecio: tipoPrecioExtra, precio: precioExtra } : null
  };
}

// El precio, su modalidad, su vigencia y lo que incluye pertenecen a la versión activa.
// incluye solo viene cuando se pidió con INCLUIR_CON_INVENTARIO
export function aRespuesta(servicio) {
  const [version] = servicio.versiones || [];
  const { versiones, ...datosServicio } = servicio;
  const { objetos, ...versionActiva } = version || {};
  return {
    ...datosServicio,
    versionActiva: version ? versionActiva : null,
    ...(objetos && { incluye: objetos.map(aObjeto) })
  };
}

// Reemplaza la versión vigente por una nueva desde hoy; la anterior queda inactiva y se conserva, porque
// las cotizaciones guardan la versión que cotizaron. objetos: [{ inventarioId, nombre, cantidad, tipoPrecioExtra, precioExtra }]
export async function crearVersion(transaction, anterior, { tipoPrecio, precio, objetos }) {
  const hoy = fechaActual();
  await transaction.versionServicio.update({ where: { id: anterior.id }, data: { estado: 'inactivo', vigenciaHasta: hoy } });
  return transaction.versionServicio.create({
    data: { servicioId: anterior.servicioId, tipoPrecio, precio, estado: 'activo', vigenciaDesde: hoy, objetos: { create: objetos } }
  });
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

// Que cada objeto exista y no se pida más de lo que hay en stock. Devuelve los objetos por id (para copiar su nombre)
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
  return porId;
}

// Un servicio nuevo queda vigente al crearlo (RF-06): su primera versión trae el precio, lo que incluye
// y los precios extra. Se crea todo en una sola operación
export async function crear(datos) {
  await asegurarTipoDisponible(datos.tipoServicioId);
  const { tipoPrecio, precio, items, ...datosServicio } = datos;
  const inventario = await asegurarObjetos(items);

  const objetos = items.map(({ inventarioId, cantidad, precioExtra }) => ({
    inventarioId,
    nombre: inventario.get(inventarioId).nombre,
    cantidad,
    tipoPrecioExtra: precioExtra?.tipoPrecio ?? null,
    precioExtra: precioExtra?.precio ?? null
  }));
  const servicio = await prisma.servicio.create({
    data: {
      ...datosServicio,
      versiones: { create: { tipoPrecio, precio, estado: 'activo', vigenciaDesde: fechaActual(), objetos: { create: objetos } } }
    },
    include: INCLUIR_CON_INVENTARIO
  });
  return aRespuesta(servicio);
}

// Se comparan solo los objetos que siguen en el inventario: los eliminados no se pueden editar
const mismoContenido = (objetos, items) => {
  const vigentes = objetos.filter((o) => o.inventarioId);
  return vigentes.length === items.length
    && items.every(({ inventarioId, cantidad }) => vigentes.some((o) => o.inventarioId === inventarioId && o.cantidad === cantidad));
};

// Si vienen items y cambian lo que incluye el servicio, se crea una versión nueva con el mismo precio
// (no pasa por Gerencia: es contenido, no precio). Los objetos que siguen conservan su precio extra; los
// que se quitan lo pierden, y los eliminados del inventario no pasan a la versión nueva. Si no vienen
// items, o son los mismos, solo se actualizan los datos del servicio
export async function actualizar(id, { items, ...datos }) {
  const actual = await obtenerModeloPorId(id);
  await asegurarTipoDisponible(datos.tipoServicioId);
  const inventario = items ? await asegurarObjetos(items) : null;
  const [version] = actual.versiones;

  const servicio = await prisma.$transaction(async (transaction) => {
    await transaction.servicio.update({ where: { id }, data: datos });
    if (items && !mismoContenido(version.objetos, items)) {
      const anteriores = new Map(version.objetos.map((objeto) => [objeto.inventarioId, objeto]));
      await crearVersion(transaction, version, {
        tipoPrecio: version.tipoPrecio,
        precio: version.precio,
        objetos: items.map(({ inventarioId, cantidad }) => ({
          inventarioId,
          nombre: inventario.get(inventarioId).nombre,
          cantidad,
          tipoPrecioExtra: anteriores.get(inventarioId)?.tipoPrecioExtra ?? null,
          precioExtra: anteriores.get(inventarioId)?.precioExtra ?? null
        }))
      });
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
