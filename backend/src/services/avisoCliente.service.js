import { prisma } from '../config/prisma.js';
import { CAMPOS_OBLIGATORIOS } from '../utils/camposSolicitud.js';
import { enviarCorreo } from '../utils/correo.js';

const ETIQUETAS = Object.fromEntries(CAMPOS_OBLIGATORIOS.map(({ campo, etiqueta }) => [campo, etiqueta]));

// AAAA-MM-DD a dd-mm-aaaa
const fechaTexto = (fecha) => fecha.split('-').reverse().join('-');
const valorTexto = (campo, valor) => {
  if (valor === null || valor === undefined || valor === '') return '—';
  return campo === 'fecha' ? fechaTexto(String(valor)) : String(valor);
};
const escapar = (texto) => String(texto).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const descripcionEvento = (evento) => `${evento.tipoEvento} del ${fechaTexto(evento.fecha)}`;
const formatoPrecio = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });

// "Lugar: Hotel Plaza → Terraza Norte"
function lineas(campos, antes, despues) {
  return campos
    .filter((campo) => campo in ETIQUETAS)
    .map((campo) => `${ETIQUETAS[campo]}: ${valorTexto(campo, antes(campo))} → ${valorTexto(campo, despues(campo))}`);
}

function armar(nombre, parrafos, datos) {
  const texto = [`Hola ${nombre},`, '', ...parrafos, '', ...datos.map((d) => `- ${d}`), '', 'NES Eventos'].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;color:#1c1917;max-width:560px">
<h2 style="color:#115e59;margin:0 0 16px">NES Eventos</h2>
<p>Hola ${escapar(nombre)},</p>
${parrafos.map((p) => `<p>${escapar(p)}</p>`).join('\n')}
<ul>${datos.map((d) => `<li>${escapar(d)}</li>`).join('')}</ul>
<p style="color:#78716c;font-size:12px;margin-top:24px">Este correo se envió automáticamente. Si tienes dudas, responde a este correo.</p>
</div>`;
  return { texto, html };
}

// Devuelve si el correo salió
async function enviar(clienteId, asunto, parrafos, datos) {
  try {
    const cliente = await prisma.cliente.findUnique({ where: { id: clienteId }, select: { nombre: true, correo: true } });
    if (!cliente) return false;
    return await enviarCorreo({ para: cliente.correo, asunto, ...armar(cliente.nombre, parrafos, datos) });
  } catch (error) {
    console.error('No se pudo avisar al cliente:', error.message);
    return false;
  }
}

// Cuando la solicitud queda registrada, una sola vez
export async function avisarRegistrada(solicitud) {
  const { id, codigo, espacio } = solicitud;
  if (solicitud.estado !== 'registrada' || solicitud.registroAvisado) return;
  try {
    // Se marca antes para no enviarlo dos veces
    const { count } = await prisma.solicitud.updateMany({ where: { id, estado: 'registrada', registroAvisado: false }, data: { registroAvisado: true } });
    if (!count) return;
    const enviado = await enviar(solicitud.clienteId, `Tu solicitud ${codigo} quedó registrada`, [
      `Registramos tu solicitud ${codigo} con estos datos. Si algo no está bien, avísanos.`,
      'Tu fecha quedará reservada cuando se confirme el evento. El siguiente paso es enviarte la cotización.'
    ], [
      `Tipo de evento: ${solicitud.tipoEvento}`,
      `Fecha: ${fechaTexto(solicitud.fecha)}`,
      `Horario: ${solicitud.horaInicio} a ${solicitud.horaFin}`,
      `Cantidad de personas: ${solicitud.cantidadPersonas}`,
      `Lugar: ${espacio?.ubicacion ? `${solicitud.lugar}, ${espacio.ubicacion}` : solicitud.lugar}`,
      ...(solicitud.incluye.length ? [`Incluye: ${solicitud.incluye.map((objeto) => `${objeto.cantidad} × ${objeto.nombre}`).join(', ')}`] : [])
    ]);
    // Si no salió, se intenta al guardar de nuevo
    if (!enviado) await prisma.solicitud.updateMany({ where: { id }, data: { registroAvisado: false } });
  } catch (error) {
    console.error('No se pudo avisar al cliente:', error.message);
  }
}

// Cuando Gerencia decide
export function avisarRevision(cambio) {
  const { evento, codigo } = cambio;
  const datos = lineas(Object.keys(cambio.cambios), (campo) => evento[campo], (campo) => cambio.cambios[campo]);
  if (cambio.estado === 'aprobado') {
    return enviar(evento.clienteId, `Cambio ${codigo} aprobado`, [
      `Revisamos el cambio que pediste para tu evento (${descripcionEvento(evento)}) y fue aprobado.`,
      'Te avisaremos cuando quede aplicado. Lo que cambia:'
    ], datos);
  }
  return enviar(evento.clienteId, `Cambio ${codigo} no aprobado`, [
    `Revisamos el cambio que pediste para tu evento (${descripcionEvento(evento)}) y no fue aprobado.`,
    `Motivo: ${cambio.motivoRechazo}`,
    'Tu evento se mantiene como estaba. Lo que habías pedido:'
  ], datos);
}

// Cuando el cambio ya quedó en el evento
export function avisarAplicado(cambio) {
  const anterior = Object.fromEntries(cambio.historial.map((h) => [h.campo, h.valorAnterior]));
  const datos = lineas(Object.keys(cambio.cambios), (campo) => anterior[campo], (campo) => cambio.evento[campo]);
  return enviar(cambio.evento.clienteId, `Tu evento ya tiene el cambio ${cambio.codigo}`, [
    `Ya aplicamos el cambio ${cambio.codigo} a tu evento (${descripcionEvento(cambio.evento)}). Así quedó:`
  ], datos);
}

// Cuando se envía el comprobante de un abono (RF-08). Los montos y fechas ya vienen calculados desde abonoCliente.service.js
export function avisarComprobante(comprobante) {
  const { clienteId, numero, codigo, evento, fechaPago, monto, total, pagado, saldo, fechaLimite } = comprobante;
  return enviar(clienteId, `Comprobante de pago N° ${numero}`, [
    `Comprobante de pago N° ${numero}.`,
    'Recibimos tu pago. Este es el detalle:'
  ], [
    `Solicitud: ${codigo}`,
    `Evento: ${descripcionEvento(evento)}`,
    `Fecha del pago: ${fechaTexto(fechaPago)}`,
    `Monto pagado: ${formatoPrecio.format(monto)}`,
    // En el sistema se asume que todos los pagos son por transferencia
    'Medio de pago: Transferencia',
    `Total del evento: ${formatoPrecio.format(total)}`,
    `Total pagado: ${formatoPrecio.format(pagado)}`,
    `Saldo pendiente: ${formatoPrecio.format(saldo)}`,
    ...(saldo > 0 ? [`Fecha límite de pago: ${fechaTexto(fechaLimite)} (dos semanas antes del evento)`] : [])
  ]);
}
