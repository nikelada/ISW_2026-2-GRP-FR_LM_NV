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

// datos es una lista de textos (se muestra como viñetas) o una lista de secciones
// { titulo, filas: [{ etiqueta, detalle?, nota?, valor?, destacado? }] }, que se muestran con su título y
// una tabla con los valores a la derecha, o { titulo, parrafos: [...] }, que se muestran como texto
// (Lucas, para la cotización y el contrato). cierre son párrafos después de los datos
function armarDatos(datos) {
  if (datos.documento) return armarDocumento(datos.documento);
  if (datos.every((dato) => typeof dato === 'string')) {
    return { texto: datos.map((d) => `- ${d}`), html: `<ul>${datos.map((d) => `<li>${escapar(d)}</li>`).join('')}</ul>` };
  }
  const texto = datos.flatMap(({ titulo, filas = [], parrafos = [] }, i) => [...(i ? [''] : []), titulo.toUpperCase(), ...parrafos, ...filas.flatMap(({ etiqueta, detalle, nota, valor }) => [
    `- ${etiqueta}${detalle ? ` (${detalle})` : ''}${valor ? `: ${valor}` : ''}`,
    ...(nota ? [`  ${nota}`] : [])
  ])]);
  const celda = 'padding:6px 0;border-bottom:1px solid #e7e5e4;vertical-align:top';
  const html = datos.map(({ titulo, filas = [], parrafos = [] }) => `<h3 style="color:#115e59;font-size:13px;text-transform:uppercase;letter-spacing:0.04em;margin:20px 0 4px">${escapar(titulo)}</h3>
${parrafos.map((p) => `<p style="margin:4px 0 8px;font-size:14px">${escapar(p)}</p>`).join('\n')}${filas.length ? `<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px">${filas.map(({ etiqueta, detalle, nota, valor, destacado }) => `<tr${destacado ? ' style="font-weight:bold"' : ''}>
<td style="${celda}">${escapar(etiqueta)}${detalle ? `<div style="color:#78716c;font-size:12px">${escapar(detalle)}</div>` : ''}${nota ? `<div style="color:#78716c;font-size:12px">${escapar(nota)}</div>` : ''}</td>
<td style="${celda};text-align:right;white-space:nowrap;padding-left:12px">${valor ? escapar(valor) : ''}</td></tr>`).join('')}</table>` : ''}`).join('\n');
  return { texto, html };
}

// Un documento formal (el contrato): título, comparecencia y cláusulas "PRIMERO: Objeto. Texto", dentro de un recuadro
function armarDocumento({ titulo, subtitulo, parrafos = [], clausulas = [] }) {
  const texto = [titulo.toUpperCase(), ...(subtitulo ? [subtitulo] : []), '', ...parrafos, ...clausulas.flatMap(({ numero, titulo: nombre, texto: contenido }) => ['', `${numero}: ${nombre}. ${contenido}`])];
  const parrafo = 'margin:0 0 12px;font-size:14px;line-height:1.6;text-align:justify';
  const html = `<div style="border:1px solid #d6d3d1;border-radius:4px;padding:24px 24px 12px;margin:20px 0;font-family:Georgia,'Times New Roman',serif;background:#ffffff">
<p style="text-align:center;font-weight:bold;font-size:15px;letter-spacing:0.06em;margin:0">${escapar(titulo.toUpperCase())}</p>
${subtitulo ? `<p style="text-align:center;color:#78716c;font-size:13px;margin:4px 0 0">${escapar(subtitulo)}</p>\n` : ''}<hr style="border:none;border-top:1px solid #e7e5e4;margin:16px 0">
${parrafos.map((p) => `<p style="${parrafo}">${escapar(p)}</p>`).join('\n')}
${clausulas.map(({ numero, titulo: nombre, texto: contenido }) => `<p style="${parrafo}"><strong>${escapar(numero)}: ${escapar(nombre)}.</strong> ${escapar(contenido)}</p>`).join('\n')}
</div>`;
  return { texto, html };
}

function armar(nombre, parrafos, datos, cierre = []) {
  const partes = armarDatos(datos);
  const texto = [`Hola ${nombre},`, '', ...parrafos, '', ...partes.texto, ...(cierre.length ? ['', ...cierre] : []), '', 'NES Eventos'].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;color:#1c1917;max-width:560px">
<h2 style="color:#115e59;margin:0 0 16px">NES Eventos</h2>
<p>Hola ${escapar(nombre)},</p>
${parrafos.map((p) => `<p>${escapar(p)}</p>`).join('\n')}
${partes.html}
${cierre.map((p) => `<p style="margin-top:20px">${escapar(p)}</p>\n`).join('')}<p style="color:#78716c;font-size:12px;margin-top:24px">Este correo se envió automáticamente. Si tienes dudas, responde a este correo.</p>
</div>`;
  return { texto, html };
}

// Devuelve si el correo salió
async function enviar(clienteId, asunto, parrafos, datos, cierre) {
  try {
    const cliente = await prisma.cliente.findUnique({ where: { id: clienteId }, select: { nombre: true, correo: true } });
    if (!cliente) return false;
    return await enviarCorreo({ para: cliente.correo, asunto, ...armar(cliente.nombre, parrafos, datos, cierre) });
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

// Cuando Producción y Comercial envía al cliente una cotización aprobada (RF-10). Va por secciones: datos
// del evento, servicios (con lo que incluyen, sin costo), adicionales (solo si se agregaron unidades extra),
// resumen y forma de pago. Los montos ya vienen calculados desde cotizacion.service.js
const COBRO = { fijo: '', por_hora: ' por hora' };
const precioUnidad = ({ precio, tipoPrecio }) => `${formatoPrecio.format(precio)}${COBRO[tipoPrecio]}`;
const conHoras = (linea) => (linea.horas === undefined ? '' : ` × ${linea.horas} h`);
const sumar = (lineas) => lineas.reduce((suma, linea) => suma + linea.subtotal, 0);

export function avisarCotizacion(cotizacion) {
  const { clienteId, codigo, evento, horario, lugar, detalles, total, abonoInicial, pagoFinal, fechaLimite } = cotizacion;
  const adicionales = detalles.flatMap((detalle) => detalle.extras.map((extra) => ({ ...extra, servicio: detalle.nombre })));

  const secciones = [
    {
      titulo: 'Datos del evento',
      filas: [
        { etiqueta: 'Evento', valor: evento.tipoEvento },
        { etiqueta: 'Fecha', valor: fechaTexto(evento.fecha) },
        ...(horario ? [{ etiqueta: 'Horario', valor: horario }] : []),
        ...(lugar ? [{ etiqueta: 'Lugar', valor: lugar }] : [])
      ]
    },
    {
      titulo: 'Servicios',
      filas: detalles.map((detalle) => {
        const incluidos = detalle.incluye.filter((objeto) => objeto.cantidad > 0);
        return {
          etiqueta: detalle.nombre,
          detalle: detalle.tipoPrecio === 'por_hora' ? `${precioUnidad(detalle)}${conHoras(detalle)}` : 'Precio fijo',
          nota: incluidos.length ? `Incluye: ${incluidos.map((o) => `${o.nombre} × ${o.cantidad}`).join(', ')}` : null,
          valor: formatoPrecio.format(detalle.subtotal)
        };
      })
    },
    ...(adicionales.length ? [{
      titulo: 'Adicionales',
      filas: adicionales.map((extra) => ({
        etiqueta: `${extra.nombre} × ${extra.cantidad}`,
        detalle: `${extra.servicio} · ${precioUnidad(extra)}${extra.tipoPrecio === 'fijo' ? ' por unidad' : ''}${conHoras(extra)}`,
        valor: formatoPrecio.format(extra.subtotal)
      }))
    }] : []),
    {
      titulo: 'Resumen',
      filas: [
        { etiqueta: 'Servicios', valor: formatoPrecio.format(sumar(detalles)) },
        ...(adicionales.length ? [{ etiqueta: 'Adicionales', valor: formatoPrecio.format(sumar(adicionales)) }] : []),
        { etiqueta: 'Total', valor: formatoPrecio.format(total), destacado: true }
      ]
    },
    {
      titulo: 'Forma de pago',
      filas: [
        { etiqueta: 'Abono inicial (50%)', valor: formatoPrecio.format(abonoInicial) },
        { etiqueta: 'Pago final', detalle: `Hasta el ${fechaTexto(fechaLimite)}, dos semanas antes del evento`, valor: formatoPrecio.format(pagoFinal) }
      ]
    }
  ];

  return enviar(
    clienteId,
    `Cotización de tu evento ${codigo}`,
    [`Te enviamos la cotización de tu evento (solicitud ${codigo}).`],
    secciones,
    ['Responde este correo para aceptar la cotización.']
  );
}

// Contrato de prestación de servicios (RF-09), que Producción y Comercial envía después de que el cliente
// acepta la cotización. No repite el detalle: remite a la cotización aceptada, que forma parte del contrato.
// Solo usa datos que el sistema tiene (no inventa condiciones como la cancelación). El pago va en dos partes
// de 50%, y el cliente lo acepta respondiendo el correo con el comprobante de transferencia del abono inicial
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// AAAA-MM-DD a "20 de diciembre de 2026", para el contrato
const fechaLarga = (fecha) => {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return `${dia} de ${MESES[mes - 1]} de ${anio}`;
};

// RF-09: el contrato va en tercera persona ("el Cliente"), con la forma usual en Chile (comparecencia y
// cláusulas PRIMERO, SEGUNDO...). Remite a la cotización aceptada en vez de repetirla
export function avisarContrato(contrato) {
  const { clienteId, codigo, cliente, fecha, evento, aceptadaEn, total, abonoInicial, pagoFinal, fechaLimite } = contrato;
  const precio = (monto) => formatoPrecio.format(monto);
  // "el siguiente evento: matrimonio, a realizarse el 20 de diciembre de 2026, entre las 19:00 y las 23:00 horas, en Hotel Plaza, para 120 personas";
  // lo que la solicitud no tenga no se menciona
  const datosEvento = [
    `${evento.tipoEvento ? `el siguiente evento: ${evento.tipoEvento.charAt(0).toLowerCase()}${evento.tipoEvento.slice(1)}, a` : 'el evento a'} realizarse el ${fechaLarga(evento.fecha)}`,
    evento.horaInicio && evento.horaFin && `entre las ${evento.horaInicio} y las ${evento.horaFin} horas`,
    evento.lugar && `en ${evento.lugar}`,
    evento.cantidadPersonas && `para ${evento.cantidadPersonas} personas`
  ].filter(Boolean).join(', ');
  const identificacion = [cliente.rut && `RUT ${cliente.rut}`, cliente.correo && `correo electrónico ${cliente.correo}`].filter(Boolean).join(', ');
  const documento = {
    titulo: 'Contrato de prestación de servicios',
    subtitulo: `Evento ${codigo}`,
    parrafos: [`Con fecha ${fechaLarga(fecha)}, entre NES Eventos, RUT (RUT empresa), en adelante "el Prestador", y ${cliente.nombre}${identificacion ? `, ${identificacion}` : ''}, en adelante "el Cliente", y conjuntamente "las Partes", se ha convenido el siguiente contrato de prestación de servicios:`],
    clausulas: [
      { numero: 'PRIMERO', titulo: 'Objeto', texto: `Por el presente instrumento, el Cliente encarga al Prestador, quien acepta, la prestación de servicios para ${datosEvento}. Los servicios contratados y su precio son los indicados en la cotización de la solicitud ${codigo}, aceptada por el Cliente con fecha ${fechaLarga(aceptadaEn)}, la que forma parte integrante del presente contrato.` },
      { numero: 'SEGUNDO', titulo: 'Precio y forma de pago', texto: `El precio total de los servicios es de ${precio(total)}, que el Cliente pagará al Prestador en dos cuotas: (a) un abono inicial equivalente al 50% del precio, esto es, ${precio(abonoInicial)}, al momento de aceptar el presente contrato; y (b) el saldo, equivalente al 50% restante, esto es, ${precio(pagoFinal)}, a más tardar el ${fechaLarga(fechaLimite)}, catorce días antes de la fecha del evento.` },
      { numero: 'TERCERO', titulo: 'Reserva y confirmación', texto: 'La fecha del evento quedará reservada y el evento se entenderá confirmado una vez que el Prestador reciba la aceptación del presente contrato y registre el pago del abono inicial. Mientras ello no ocurra, el Prestador no garantiza la disponibilidad de la fecha.' },
      { numero: 'CUARTO', titulo: 'Modificaciones', texto: `Toda modificación de los servicios contratados deberá ser solicitada por el Cliente al Prestador respondiendo a este correo, con el asunto "Cambios Evento ${codigo}".` },
      // Texto general: la cancelación no está en el sistema y se resuelve fuera de él
      { numero: 'QUINTO', titulo: 'Cancelación', texto: 'Si el Cliente decide cancelar el evento, deberá comunicarlo por escrito al Prestador respondiendo a este correo, con la mayor anticipación posible. Las consecuencias de la cancelación, incluido el destino de los montos pagados, serán acordadas por las Partes conforme a la legislación vigente. Si el Prestador no pudiera prestar los servicios por causas que le sean imputables, restituirá al Cliente los montos pagados. Ninguna de las Partes responderá por incumplimientos debidos a caso fortuito o fuerza mayor.' },
      // "sin perjuicio..." porque la Ley 19.496 (art. 16 letra e) deja sin efecto las limitaciones absolutas de responsabilidad
      { numero: 'SEXTO', titulo: 'Daños y responsabilidad', texto: 'El Cliente será responsable de los daños que él o sus invitados causen a las instalaciones, equipos y demás bienes dispuestos para el evento. El Prestador no asume responsabilidad por la pérdida, hurto o daño de objetos personales del Cliente o de sus invitados, ni por los daños que estos causen, sin perjuicio de su responsabilidad por los hechos que le sean imputables.' },
      { numero: 'SÉPTIMO', titulo: 'Aceptación', texto: 'El Cliente aceptará el presente contrato respondiendo a este correo desde la dirección indicada y adjuntando el comprobante de pago del abono inicial. Las Partes acuerdan que dicha aceptación tendrá el mismo valor que su firma, conforme a la Ley N° 19.799 sobre documentos electrónicos y firma electrónica.' }
    ]
  };

  return enviar(
    clienteId,
    `Contrato de tu evento ${codigo}`,
    [`Te enviamos el contrato de prestación de servicios de tu evento, según la cotización que aceptaste. Revísalo con calma antes de aceptarlo.`],
    { documento },
    ['Para aceptar este contrato, responde este correo adjuntando el comprobante de transferencia del abono inicial.']
  );
}
