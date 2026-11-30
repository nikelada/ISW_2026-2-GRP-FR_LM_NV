import { prisma } from '../config/prisma.js';

const INCLUIR_INVENTARIO = {
  inventario: {
    include: { inventario: { select: { nombre: true, categoria: true, stock: true } } },
    orderBy: { inventario: { nombre: 'asc' } }
  }
};

// Cada tipo con los objetos del inventario que incluye
function aRespuesta({ inventario, ...tipo }) {
  return {
    ...tipo,
    incluye: inventario.map(({ inventarioId, cantidad, inventario: objeto }) => ({ inventarioId, cantidad, ...objeto }))
  };
}

export async function listar() {
  const tipos = await prisma.tipoEvento.findMany({ include: INCLUIR_INVENTARIO, orderBy: { nombre: 'asc' } });
  return tipos.map(aRespuesta);
}

// Si ya existe (aunque cambien las mayúsculas) se devuelve ese
export async function crear({ nombre }) {
  const existente = await prisma.tipoEvento.findFirst({ where: { nombre: { equals: nombre, mode: 'insensitive' } } });
  if (existente) {
    throw Object.assign(new Error(`El tipo de evento «${existente.nombre}» ya existe.`), {
      status: 409,
      detalles: { errores: { nombre: 'Ya está en la lista.' }, tipoExistente: existente }
    });
  }
  return aRespuesta(await prisma.tipoEvento.create({ data: { nombre }, include: INCLUIR_INVENTARIO }));
}

// Reemplaza la lista de objetos del tipo. No se puede pedir más de lo que hay en stock
export async function actualizarInventario(id, items) {
  const tipo = await prisma.tipoEvento.findUnique({ where: { id } });
  if (!tipo) throw Object.assign(new Error('Tipo de evento no encontrado.'), { status: 404 });

  const objetos = await prisma.inventario.findMany({ where: { id: { in: items.map((item) => item.inventarioId) } } });
  const porId = new Map(objetos.map((objeto) => [objeto.id, objeto]));
  for (const { inventarioId, cantidad } of items) {
    const objeto = porId.get(inventarioId);
    let error = null;
    if (!objeto) error = 'Uno de los objetos ya no está en el inventario.';
    else if (cantidad > objeto.stock) error = `De «${objeto.nombre}» hay ${objeto.stock} en stock.`;
    if (error) {
      throw Object.assign(new Error('Revisa los objetos del tipo de evento.'), { status: 400, detalles: { errores: { items: error } } });
    }
  }

  const actualizado = await prisma.$transaction(async (transaction) => {
    await transaction.tipoEventoInventario.deleteMany({ where: { tipoEventoId: id } });
    await transaction.tipoEventoInventario.createMany({ data: items.map((item) => ({ ...item, tipoEventoId: id })) });
    return transaction.tipoEvento.findUnique({ where: { id }, include: INCLUIR_INVENTARIO });
  });
  return aRespuesta(actualizado);
}

// Lo que incluye un tipo, para copiarlo en la solicitud
export async function copiarInventario(nombre) {
  if (!nombre) return [];
  const tipo = await prisma.tipoEvento.findUnique({ where: { nombre }, include: INCLUIR_INVENTARIO });
  return (tipo?.inventario ?? []).map(({ cantidad, inventario }) => ({ nombre: inventario.nombre, cantidad }));
}

// La solicitud y los cambios solo aceptan tipos de la lista
export async function asegurarTipoEvento(nombre) {
  if (!nombre) return;
  const tipo = await prisma.tipoEvento.findUnique({ where: { nombre } });
  if (!tipo) {
    throw Object.assign(new Error('El tipo de evento no está en la lista.'), {
      status: 400,
      detalles: { errores: { tipoEvento: 'Elige un tipo de evento de la lista o agrega uno nuevo.' } }
    });
  }
}
