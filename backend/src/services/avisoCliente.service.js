import { prisma } from '../config/prisma.js';
import { enviarCorreo } from '../utils/correo.js';
import { CAMPOS_OBLIGATORIOS } from './solicitud.service.js';

const ETIQUETAS = Object.fromEntries(CAMPOS_OBLIGATORIOS.map(({ campo, etiqueta }) => [campo, etiqueta]));

// AAAA-MM-DD a dd-mm-aaaa
const fechaTexto = (fecha) => fecha.split('-').reverse().join('-');
const valorTexto = (campo, valor) => {
  if (valor === null || valor === undefined || valor === '') return '—';
  return campo === 'fecha' ? fechaTexto(String(valor)) : String(valor);
};
const escapar = (texto) => String(texto).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const descripcionEvento = (evento) => `${evento.tipoEvento} del ${fechaTexto(evento.fecha)}`;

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

async function enviar(cambio, asunto, parrafos, datos) {
  try {
    const cliente = await prisma.cliente.findUnique({ where: { id: cambio.evento.clienteId }, select: { nombre: true, correo: true } });
    if (!cliente) return;
    await enviarCorreo({ para: cliente.correo, asunto, ...armar(cliente.nombre, parrafos, datos) });
  } catch (error) {
    console.error('No se pudo avisar al cliente:', error.message);
  }
}

// Cuando Gerencia decide
export function avisarRevision(cambio) {
  const { evento, codigo } = cambio;
  const datos = lineas(Object.keys(cambio.cambios), (campo) => evento[campo], (campo) => cambio.cambios[campo]);
  if (cambio.estado === 'aprobado') {
    return enviar(cambio, `Cambio ${codigo} aprobado`, [
      `Revisamos el cambio que pediste para tu evento (${descripcionEvento(evento)}) y fue aprobado.`,
      'Te avisaremos cuando quede aplicado. Lo que cambia:'
    ], datos);
  }
  return enviar(cambio, `Cambio ${codigo} no aprobado`, [
    `Revisamos el cambio que pediste para tu evento (${descripcionEvento(evento)}) y no fue aprobado.`,
    'Tu evento se mantiene como estaba. Lo que habías pedido:'
  ], datos);
}

// Cuando el cambio ya quedó en el evento
export function avisarAplicado(cambio) {
  const anterior = Object.fromEntries(cambio.historial.map((h) => [h.campo, h.valorAnterior]));
  const datos = lineas(Object.keys(cambio.cambios), (campo) => anterior[campo], (campo) => cambio.evento[campo]);
  return enviar(cambio, `Tu evento ya tiene el cambio ${cambio.codigo}`, [
    `Ya aplicamos el cambio ${cambio.codigo} a tu evento (${descripcionEvento(cambio.evento)}). Así quedó:`
  ], datos);
}
