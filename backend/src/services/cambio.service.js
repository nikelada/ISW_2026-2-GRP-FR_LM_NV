import { prisma } from '../config/prisma.js';
import { crearConCodigo } from '../utils/codigo.js';
import { asegurarFechaLibre, buscarConflictos } from './calendario.service.js';
import { aFecha, aHora, asegurarFechaNoPasada, lugarDeEspacio, obtenerPorId as obtenerEvento } from './solicitud.service.js';
import { avisarAplicado, avisarRevision } from './avisoCliente.service.js';
import { asegurarTipoEvento, copiarInventario } from './tipoEvento.service.js';

const FACTORES = ['revisionRecursos', 'revisionAnticipacion', 'revisionCosto', 'revisionOtrosEventos'];
const ESTADOS = ['pendiente', 'aprobado', 'rechazado'];
const CAMPOS_HORARIO = ['fecha', 'horaInicio', 'horaFin'];

function httpError(status, message, detalles) {
  return Object.assign(new Error(message), { status, detalles });
}

// Pasa fecha y horas al formato que guarda prisma
function aColumna(campo, valor) {
  if (campo === 'fecha') return aFecha(valor);
  if (campo === 'horaInicio' || campo === 'horaFin') return aHora(valor);
  return valor;
}

function asegurarEventoAbierto(evento) {
  if (evento.cerrado) throw httpError(409, 'El evento ya está cerrado y no se puede modificar.');
}

const cambiaHorario = (cambios) => CAMPOS_HORARIO.some((campo) => campo in cambios);

// Cómo quedaría el evento con el cambio
function eventoConCambios(evento, cambios) {
  return { ...evento, ...cambios };
}

// Si cambia la fecha u hora, muestra con qué eventos confirmados chocaría (para que lo vea gerencia)
async function conflictosPropuestos(evento, cambios) {
  if (!cambiaHorario(cambios)) return [];
  const propuesto = eventoConCambios(evento, cambios);
  return buscarConflictos({ fecha: propuesto.fecha, horaInicio: propuesto.horaInicio, horaFin: propuesto.horaFin, excluirId: evento.id });
}

async function conDetalle(cambio) {
  const evento = await obtenerEvento(cambio.solicitudId);
  return {
    ...cambio,
    evento,
    conflictos: cambio.estado === 'pendiente' ? await conflictosPropuestos(evento, cambio.cambios) : []
  };
}

export async function listar({ estado, solicitudId } = {}) {
  if (estado && !ESTADOS.includes(estado)) throw httpError(400, 'Estado de cambio inválido.');
  const cambios = await prisma.solicitudCambio.findMany({
    where: { estado: estado || undefined, solicitudId: solicitudId || undefined },
    include: { historial: true },
    orderBy: { createdAt: 'desc' }
  });
  return Promise.all(cambios.map(conDetalle));
}

// Con su historial, para mostrar el valor que tenía antes de aplicarse
export async function obtenerPorId(id) {
  const cambio = await prisma.solicitudCambio.findUnique({ where: { id }, include: { historial: true } });
  if (!cambio) throw httpError(404, 'Cambio no encontrado.');
  return conDetalle(cambio);
}

// Solo para eventos confirmados. Queda pendiente hasta que gerencia lo revise (el evento no cambia aún)
export async function registrar({ solicitudId, cambios, motivo }, usuario) {
  const evento = await obtenerEvento(solicitudId);
  if (evento.estado !== 'confirmado') {
    throw httpError(409, 'Solo los eventos confirmados se modifican con una solicitud de cambio; la solicitud aún puede editarse directamente.');
  }
  asegurarEventoAbierto(evento);
  // Si es un espacio, el lugar es su nombre
  if (cambios.espacioId) cambios = { ...cambios, lugar: await lugarDeEspacio(cambios.espacioId) };
  else if ('espacioId' in cambios && !cambios.lugar) throw httpError(400, 'Revisa los datos del cambio.', { errores: { lugar: 'Indica el nuevo lugar.' } });
  const distintos = Object.fromEntries(Object.entries(cambios).filter(([campo, valor]) => evento[campo] !== valor));
  if (!Object.keys(distintos).length) throw httpError(400, 'Los nuevos valores son iguales a los actuales.');
  asegurarFechaNoPasada(distintos.fecha);
  await asegurarTipoEvento(distintos.tipoEvento);
  const propuesto = eventoConCambios(evento, distintos);
  if (propuesto.horaFin <= propuesto.horaInicio) {
    throw httpError(400, 'Revisa los datos del cambio.', { errores: { horaFin: 'La hora de término debe ser posterior a la de inicio.' } });
  }

  const creado = await crearConCodigo(prisma.solicitudCambio, 'CAM', {
    data: { solicitudId, cambios: distintos, motivo, registradoPor: usuario.name }
  });
  return conDetalle(creado);
}

// Gerencia aprueba o rechaza. Para aprobar tiene que marcar los 4 factores.
// Si se rechaza, el evento queda igual. Al cliente le llega un correo con la decisión
export async function revisar(id, { decision, ...factores }, usuario) {
  const cambio = await obtenerPorId(id);
  if (cambio.estado !== 'pendiente') throw httpError(409, 'Este cambio ya fue revisado.');
  if (decision === 'aprobar') asegurarEventoAbierto(cambio.evento);
  if (decision === 'aprobar' && !FACTORES.every((factor) => factores[factor])) {
    throw httpError(400, 'Para aprobar, Gerencia debe marcar como revisados los cuatro factores.');
  }

  // Solo si sigue pendiente
  const { count } = await prisma.solicitudCambio.updateMany({
    where: { id, estado: 'pendiente' },
    data: {
      ...factores,
      estado: decision === 'aprobar' ? 'aprobado' : 'rechazado',
      revisadoPor: usuario.name,
      revisadoEn: new Date()
    }
  });
  if (!count) throw httpError(409, 'Este cambio ya fue revisado.');
  const detalle = await obtenerPorId(id);
  // El correo se manda sin esperar la respuesta
  avisarRevision(detalle);
  return detalle;
}

// Aplica solo lo que aprobó gerencia. Si cambia fecha u hora se revisa de nuevo que no
// choque con otro evento confirmado, y cada dato cambiado queda en el historial.
export async function aplicar(id, usuario) {
  const cambio = await obtenerPorId(id);
  if (cambio.estado !== 'aprobado') throw httpError(409, 'Solo se pueden aplicar cambios aprobados por Gerencia.');
  if (cambio.aplicadoEn) throw httpError(409, 'Este cambio ya fue aplicado.');

  const { evento } = cambio;
  if (evento.estado !== 'confirmado') throw httpError(409, 'El evento ya no está confirmado.');
  asegurarEventoAbierto(evento);
  const nuevo = eventoConCambios(evento, cambio.cambios);
  if (nuevo.horaFin <= nuevo.horaInicio) throw httpError(409, 'Con los datos actuales del evento, el horario aprobado no es válido.');
  if (cambiaHorario(cambio.cambios)) await asegurarFechaLibre(nuevo);

  const campos = Object.keys(cambio.cambios);
  // Si cambió el tipo de evento, el evento queda con lo que incluye el nuevo
  const incluye = 'tipoEvento' in cambio.cambios && { deleteMany: {}, create: await copiarInventario(cambio.cambios.tipoEvento) };
  // El id del espacio no va al historial, ahí basta con el lugar
  const camposHistorial = campos.filter((campo) => campo !== 'espacioId');
  await prisma.$transaction(async (transaction) => {
    // Va primero para que no se aplique dos veces
    const { count } = await transaction.solicitudCambio.updateMany({
      where: { id, estado: 'aprobado', aplicadoEn: null },
      data: { aplicadoPor: usuario.name, aplicadoEn: new Date() }
    });
    if (!count) throw httpError(409, 'Este cambio ya fue aplicado.');
    await transaction.solicitud.update({
      where: { id: evento.id },
      data: {
        ...Object.fromEntries(campos.map((campo) => [campo, aColumna(campo, cambio.cambios[campo])])),
        ...(incluye && { incluye })
      }
    });
    await transaction.historialEvento.createMany({
      data: camposHistorial.map((campo) => ({
        solicitudId: evento.id,
        cambioId: id,
        campo,
        valorAnterior: evento[campo] === null ? null : String(evento[campo]),
        valorNuevo: String(cambio.cambios[campo]),
        usuario: usuario.name
      }))
    });
  });
  const aplicado = await obtenerPorId(id);
  avisarAplicado(aplicado);
  return aplicado;
}
