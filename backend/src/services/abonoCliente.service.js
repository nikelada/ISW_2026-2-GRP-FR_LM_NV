import { prisma } from '../config/prisma.js';
import { fechaActual } from '../utils/fecha.js';
import { aRespuesta as aRespuestaCotizacion, fechaPagoFinal, INCLUIR_COTIZACION } from './cotizacion.service.js';
import { aFecha, textoFecha, textoHora } from './solicitud.service.js';
import { asegurarFechaLibre } from './calendario.service.js';
import { avisarComprobante, avisarContrato } from './avisoCliente.service.js';

const formatoPrecio = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
// AAAA-MM-DD a dd-mm-aaaa, para los mensajes
const fechaDDMMAAAA = (fecha) => textoFecha(fecha).split('-').reverse().join('-');
const conflicto = (mensaje, detalles) => Object.assign(new Error(mensaje), { status: 409, ...(detalles && { detalles }) });
const sumar = (abonos) => abonos.reduce((suma, abono) => suma + abono.monto, 0);

const INCLUIR_CON_ABONOS = {
  ...INCLUIR_COTIZACION,
  abonos: { orderBy: [{ fecha: 'asc' }, { id: 'asc' }] }
};

// La cotización aceptada con sus abonos (RF-08): lo pagado, el 50% inicial y lo que falta
function aRespuesta({ abonos, ...cotizacion }) {
  const abonoActual = sumar(abonos);
  return {
    ...aRespuestaCotizacion(cotizacion),
    abonos: abonos.map(({ id, monto, fecha, createdAt }) => ({ id, monto, fecha: textoFecha(fecha), createdAt })),
    abonoActual,
    abonoMinimo: cotizacion.total / 2,
    saldoPendiente: cotizacion.total - abonoActual,
    // fecha límite del pago final (dos semanas antes del evento), para mostrar si está atrasado
    fechaPagoFinal: cotizacion.solicitud?.fecha ? textoFecha(fechaPagoFinal(cotizacion.solicitud.fecha)) : null
  };
}

// Cotizaciones aceptadas por el cliente, con sus abonos
export async function listar() {
  const cotizaciones = await prisma.cotizacion.findMany({
    where: { estado: 'aceptada' },
    include: INCLUIR_CON_ABONOS,
    orderBy: { createdAt: 'desc' }
  });
  return cotizaciones.map(aRespuesta);
}

async function obtenerCotizacion(cotizacionId) {
  const cotizacion = await prisma.cotizacion.findUnique({ where: { id: cotizacionId }, include: INCLUIR_CON_ABONOS });
  if (!cotizacion) throw Object.assign(new Error('Cotización no encontrada.'), { status: 404 });
  return aRespuesta(cotizacion);
}

// RF-08: registra un abono de una cotización aceptada cuyo contrato ya está firmado (RF-09). La fecha va
// entre el día de la aceptación y hoy, y el monto no puede superar el saldo pendiente. Mientras el evento no
// esté confirmado, cada abono revisa que su fecha no haya llegado y que no choque con otro evento confirmado,
// y el abono con el que lo pagado llega al 50% confirma el evento (contrato firmado + 50% = confirmado)
export async function registrar({ cotizacionId, monto, fecha }) {
  const fechaPago = aFecha(fecha);
  const eventoConfirmado = await prisma.$transaction(async (transaction) => {
    const cotizacion = await transaction.cotizacion.findUnique({
      where: { id: cotizacionId },
      include: { abonos: { select: { monto: true } }, solicitud: { select: { estado: true, fecha: true, horaInicio: true, horaFin: true } } }
    });
    if (!cotizacion) throw Object.assign(new Error('Cotización no encontrada.'), { status: 404 });
    if (cotizacion.estado !== 'aceptada') throw conflicto('Solo se pueden registrar abonos en cotizaciones aceptadas por el cliente.');
    if (cotizacion.solicitud.estado === 'pendiente') {
      throw conflicto('La solicitud tiene datos pendientes; complétala antes de registrar abonos.');
    }
    if (!cotizacion.contratoFirmadoEn) throw conflicto('Primero registra que el cliente firmó el contrato.');
    if (fechaPago > fechaActual()) throw conflicto('La fecha del abono no puede ser posterior a hoy.');
    if (cotizacion.aceptadaEn && fechaPago < cotizacion.aceptadaEn) {
      throw conflicto(`La fecha del abono no puede ser anterior a la aceptación de la cotización (${fechaDDMMAAAA(cotizacion.aceptadaEn)}).`);
    }

    const abonoActual = sumar(cotizacion.abonos);
    const saldoPendiente = cotizacion.total - abonoActual;
    if (monto > saldoPendiente) {
      throw conflicto(`El abono supera el saldo pendiente (${formatoPrecio.format(saldoPendiente)}).`, { saldoPendiente });
    }

    // Mientras el evento no esté confirmado se revisa su fecha (no la del abono)
    if (cotizacion.solicitud.estado !== 'confirmado') {
      await asegurarFechaDisponible(cotizacion, 'No se puede registrar el abono: la fecha del evento ya llegó o pasó.');
    }

    await transaction.abonoCliente.create({ data: { cotizacionId, monto, fecha: fechaPago } });
    return confirmarSiCorresponde(transaction, cotizacion, abonoActual + monto);
  });
  return { ...(await obtenerCotizacion(cotizacionId)), eventoConfirmado };
}

// RF-09: con el contrato firmado y lo pagado en el 50% o más, la solicitud pasa a confirmado. La fecha del
// evento ya se revisó antes de llamarla. Devuelve si la confirmó
async function confirmarSiCorresponde(transaction, cotizacion, pagado) {
  if (cotizacion.solicitud.estado === 'confirmado' || pagado < Math.ceil(cotizacion.total / 2)) return false;
  await transaction.solicitud.update({ where: { id: cotizacion.solicitudId }, data: { estado: 'confirmado' } });
  return true;
}

// Que la fecha del evento no haya llegado y que no choque con otro evento confirmado (RF-03)
// Si choca, el 409 del calendario trae la solicitud completa de cada evento con que choca (con su cliente);
// desde abonos se deja solo su código, fecha y horario
async function asegurarFechaDisponible({ solicitudId, solicitud }, mensajeFechaPasada) {
  if (solicitud.fecha <= fechaActual()) throw conflicto(mensajeFechaPasada);
  try {
    await asegurarFechaLibre({
      id: solicitudId,
      fecha: textoFecha(solicitud.fecha),
      horaInicio: textoHora(solicitud.horaInicio),
      horaFin: textoHora(solicitud.horaFin)
    });
  } catch (error) {
    if (error.detalles?.conflictos) {
      error.detalles.conflictos = error.detalles.conflictos.map(({ codigo, fecha, horaInicio, horaFin }) => ({ codigo, fecha, horaInicio, horaFin }));
    }
    throw error;
  }
}

// RF-08: calcula el comprobante de un abono y se lo envía al cliente por correo (avisoCliente.service.js lo
// redacta). El número y lo pagado se calculan por orden de registro (id), así el comprobante dice siempre lo
// mismo aunque se reenvíe después o se registre otro abono con fecha anterior. No cambia la BD.
export async function enviarComprobante(abonoId) {
  const abono = await prisma.abonoCliente.findUnique({
    where: { id: abonoId },
    select: {
      id: true,
      monto: true,
      fecha: true,
      cotizacion: {
        select: {
          total: true,
          abonos: { select: { id: true, monto: true }, orderBy: { id: 'asc' } },
          solicitud: { select: { codigo: true, tipoEvento: true, fecha: true, clienteId: true, cliente: { select: { correo: true } } } }
        }
      }
    }
  });
  if (!abono) throw Object.assign(new Error('Abono no encontrado.'), { status: 404 });
  const { cotizacion } = abono;
  const { solicitud } = cotizacion;
  if (!solicitud.cliente.correo) throw conflicto('El cliente no tiene un correo registrado.');

  const posicion = cotizacion.abonos.findIndex(({ id }) => id === abono.id) + 1;
  const numero = `${solicitud.codigo}-${posicion}`;
  const pagado = sumar(cotizacion.abonos.slice(0, posicion));
  const enviado = await avisarComprobante({
    clienteId: solicitud.clienteId,
    numero,
    codigo: solicitud.codigo,
    evento: { tipoEvento: solicitud.tipoEvento, fecha: textoFecha(solicitud.fecha) },
    fechaPago: textoFecha(abono.fecha),
    monto: abono.monto,
    total: cotizacion.total,
    pagado,
    saldo: Math.max(cotizacion.total - pagado, 0),
    fechaLimite: textoFecha(fechaPagoFinal(solicitud.fecha))
  });
  if (!enviado) {
    throw Object.assign(new Error('No se pudo enviar el comprobante. Inténtalo de nuevo; si sigue fallando, avisa al administrador.'), { status: 503 });
  }
  return { correo: solicitud.cliente.correo, numero };
}

// RF-09: Producción y Comercial envía (o reenvía) por correo el contrato de una cotización aceptada.
// Se guarda cuándo. Primero se envía el correo: si no sale, no cambia nada
export async function enviarContrato(cotizacionId) {
  const cotizacion = await prisma.cotizacion.findUnique({
    where: { id: cotizacionId },
    select: {
      estado: true,
      total: true,
      aceptadaEn: true,
      contratoFirmadoEn: true,
      solicitud: {
        select: {
          codigo: true,
          estado: true,
          clienteId: true,
          // datos del evento para el contrato
          tipoEvento: true,
          fecha: true,
          horaInicio: true,
          horaFin: true,
          cantidadPersonas: true,
          lugar: true,
          espacio: { select: { nombre: true } },
          cliente: { select: { nombre: true, rut: true, correo: true } }
        }
      }
    }
  });
  if (!cotizacion) throw Object.assign(new Error('Cotización no encontrada.'), { status: 404 });
  if (cotizacion.estado !== 'aceptada') throw conflicto('Solo se envía el contrato de cotizaciones aceptadas por el cliente.');
  const { solicitud } = cotizacion;
  if (cotizacion.contratoFirmadoEn || solicitud.estado === 'confirmado') throw conflicto('El contrato ya está firmado.');
  if (!solicitud.cliente.correo) throw conflicto('El cliente no tiene un correo registrado.');

  // Dos pagos: el abono inicial (la mitad, redondeada hacia arriba) y el resto
  const abonoInicial = Math.ceil(cotizacion.total / 2);
  const enviado = await avisarContrato({
    clienteId: solicitud.clienteId,
    codigo: solicitud.codigo,
    cliente: solicitud.cliente,
    fecha: textoFecha(fechaActual()),
    evento: {
      tipoEvento: solicitud.tipoEvento,
      fecha: textoFecha(solicitud.fecha),
      horaInicio: textoHora(solicitud.horaInicio),
      horaFin: textoHora(solicitud.horaFin),
      lugar: solicitud.espacio?.nombre ?? solicitud.lugar,
      cantidadPersonas: solicitud.cantidadPersonas
    },
    aceptadaEn: textoFecha(cotizacion.aceptadaEn),
    total: cotizacion.total,
    abonoInicial,
    pagoFinal: cotizacion.total - abonoInicial,
    fechaLimite: textoFecha(fechaPagoFinal(solicitud.fecha))
  });
  if (!enviado) {
    throw Object.assign(new Error('No se pudo enviar el contrato. Inténtalo de nuevo; si sigue fallando, avisa al administrador.'), { status: 503 });
  }

  await prisma.cotizacion.update({ where: { id: cotizacionId }, data: { contratoEnviadoEn: new Date() } });
  return { cotizacion: await obtenerCotizacion(cotizacionId), correo: solicitud.cliente.correo };
}

// RF-09: Producción y Comercial registra que el cliente firmó el contrato (lo firma respondiendo el correo del
// contrato con el comprobante del abono inicial, así que este debe haberse enviado). Desde ahí se pueden
// registrar abonos. Si ya había abonos que llegan al 50% (registrados antes de este paso), confirma el evento
export async function firmarContrato(cotizacionId, { fechaFirma }) {
  const fecha = aFecha(fechaFirma);
  const eventoConfirmado = await prisma.$transaction(async (transaction) => {
    const cotizacion = await transaction.cotizacion.findUnique({
      where: { id: cotizacionId },
      include: { abonos: { select: { monto: true } }, solicitud: { select: { estado: true, fecha: true, horaInicio: true, horaFin: true } } }
    });
    if (!cotizacion) throw Object.assign(new Error('Cotización no encontrada.'), { status: 404 });
    if (cotizacion.estado !== 'aceptada') throw conflicto('Solo se registra el contrato firmado de una cotización aceptada por el cliente.');
    if (cotizacion.contratoFirmadoEn) throw conflicto('El contrato ya está firmado.');
    if (cotizacion.solicitud.estado === 'pendiente') throw conflicto('La solicitud tiene datos pendientes; complétala antes de registrar el contrato.');
    if (!cotizacion.contratoEnviadoEn) throw conflicto('Primero envía el contrato al cliente: lo firma respondiendo ese correo.');
    if (fecha > fechaActual()) throw conflicto('La fecha de firma no puede ser posterior a hoy.', { errores: { fechaFirma: 'Usa hoy o una fecha anterior.' } });
    if (cotizacion.aceptadaEn && fecha < cotizacion.aceptadaEn) {
      throw conflicto(`La fecha de firma no puede ser anterior a la aceptación de la cotización (${fechaDDMMAAAA(cotizacion.aceptadaEn)}).`, {
        errores: { fechaFirma: 'Revisa la fecha.' }
      });
    }
    await asegurarFechaDisponible(cotizacion, 'No se puede registrar el contrato: la fecha del evento ya llegó o pasó.');

    await transaction.cotizacion.update({ where: { id: cotizacionId }, data: { contratoFirmadoEn: fecha } });
    return confirmarSiCorresponde(transaction, cotizacion, sumar(cotizacion.abonos));
  });
  return { ...(await obtenerCotizacion(cotizacionId)), eventoConfirmado };
}
