// Entero positivo (número o texto con dígitos); si no, null
function idPositivo(valor) {
  if (!/^\d+$/.test(String(valor ?? '').trim())) return null;
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const ESTADOS_COTIZACION = [
  'pendiente_revision',
  'modificaciones_solicitadas',
  'aprobada',
  'enviada',
  'aceptada',
  'rechazada',
  'sin_respuesta'
];

// Filtros del listado: ?estado=&solicitudId= (ambos opcionales). estado puede traer varios separados
// por coma, ej. ?estado=aprobada,enviada
export function validarFiltros(req, res, next) {
  const errores = {};
  const texto = String(req.query.estado || '').trim();
  const estados = texto ? texto.split(',').map((estado) => estado.trim()) : undefined;
  const solicitudId = req.query.solicitudId ? idPositivo(req.query.solicitudId) : undefined;

  if (estados?.some((estado) => !ESTADOS_COTIZACION.includes(estado))) errores.estado = 'El estado de cotización no es válido.';
  if (solicitudId === null) errores.solicitudId = 'La solicitud indicada no es válida.';

  if (Object.keys(errores).length) {
    return res.status(400).json({ message: 'Revisa los filtros de búsqueda.', errores });
  }

  req.filtros = { estados, solicitudId };
  next();
}

const MAXIMO_EXTRAS = 50;
const MAXIMO_CANTIDAD_EXTRA = 10000;

// Para calcular o crear una cotización: { solicitudId, servicios?: [servicioId, ...], extras?: [...] }
// Si no se manda la lista se usan los servicios de la solicitud; si se manda, no puede venir vacía.
// extras son unidades extra de objetos de los servicios: [{ servicioId, inventarioId, cantidad }]
export function validarCalculo(req, res, next) {
  const errores = {};
  const solicitudId = idPositivo(req.body.solicitudId);
  if (!solicitudId) errores.solicitudId = 'Selecciona una solicitud válida.';

  let servicios;
  if (req.body.servicios === undefined) {
    servicios = undefined;
  } else if (!Array.isArray(req.body.servicios) || req.body.servicios.length === 0) {
    errores.servicios = 'Selecciona al menos un servicio.';
  } else {
    servicios = req.body.servicios.map(idPositivo);
    if (servicios.includes(null)) errores.servicios = 'Hay servicios con un identificador inválido.';
    else if (new Set(servicios).size !== servicios.length) errores.servicios = 'No se puede repetir un servicio.';
  }

  const extras = req.body.extras ?? [];
  const clave = (extra) => `${Number(extra.servicioId)}-${Number(extra.inventarioId)}`;
  if (!Array.isArray(extras)) errores.extras = 'Indica las unidades extra.';
  else if (extras.length > MAXIMO_EXTRAS) errores.extras = `No se pueden agregar más de ${MAXIMO_EXTRAS} extras.`;
  else if (extras.some((extra) => !idPositivo(extra?.servicioId) || !idPositivo(extra?.inventarioId))) errores.extras = 'Hay extras con un identificador inválido.';
  else if (extras.some((extra) => !idPositivo(extra.cantidad) || Number(extra.cantidad) > MAXIMO_CANTIDAD_EXTRA)) {
    errores.extras = `Cada cantidad extra debe ser un número entero entre 1 y ${MAXIMO_CANTIDAD_EXTRA}.`;
  } else if (new Set(extras.map(clave)).size !== extras.length) errores.extras = 'Un objeto extra está repetido en el mismo servicio.';

  if (Object.keys(errores).length) {
    return res.status(400).json({ message: 'Revisa los datos de la cotización.', errores });
  }

  req.body = {
    solicitudId,
    servicios,
    extras: extras.map((extra) => ({ servicioId: Number(extra.servicioId), inventarioId: Number(extra.inventarioId), cantidad: Number(extra.cantidad) }))
  };
  next();
}

// Mismos valores que el enum MotivoModificacion del schema de Prisma
const MOTIVOS_MODIFICACION = ['servicio_no_disponible', 'precio_desactualizado', 'otro'];
const MAXIMO_COMENTARIO = 1000;

// RF-10: Gerencia solicita modificaciones con { motivos: [...], comentario }.
// Al menos un motivo (sin repetir) y un comentario obligatorio de hasta 1000 caracteres.
export function validarSolicitudModificaciones(req, res, next) {
  const errores = {};
  const { motivos } = req.body;
  const comentario = String(req.body.comentario ?? '').trim();

  if (!Array.isArray(motivos) || !motivos.length) errores.motivos = 'Selecciona al menos un motivo.';
  else if (motivos.some((motivo) => !MOTIVOS_MODIFICACION.includes(motivo))) errores.motivos = 'Hay motivos que no son válidos.';
  else if (new Set(motivos).size !== motivos.length) errores.motivos = 'No se puede repetir un motivo.';

  if (!comentario) errores.comentario = 'Escribe un comentario para Producción y Comercial.';
  else if (comentario.length > MAXIMO_COMENTARIO) errores.comentario = `El comentario no puede superar ${MAXIMO_COMENTARIO} caracteres.`;

  if (Object.keys(errores).length) {
    return res.status(400).json({ message: 'Revisa la solicitud de modificaciones.', errores });
  }

  req.body = { motivos, comentario };
  next();
}

// Mismos valores que el enum MotivoRechazo del schema de Prisma
const MOTIVOS_RECHAZO = ['precio', 'otra_empresa', 'evento_cancelado', 'no_respondio', 'otro'];

// RF-10: el cliente no aceptó la cotización: { motivos: [...], detalle? }.
// Al menos un motivo (sin repetir); "no_respondio" va solo, porque deja la cotización "sin respuesta".
// El detalle es opcional, de hasta 1000 caracteres.
export function validarRechazo(req, res, next) {
  const errores = {};
  const { motivos } = req.body;
  const detalle = String(req.body.detalle ?? '').trim();

  if (!Array.isArray(motivos) || !motivos.length) errores.motivos = 'Selecciona al menos un motivo.';
  else if (motivos.some((motivo) => !MOTIVOS_RECHAZO.includes(motivo))) errores.motivos = 'Hay motivos que no son válidos.';
  else if (new Set(motivos).size !== motivos.length) errores.motivos = 'No se puede repetir un motivo.';
  else if (motivos.includes('no_respondio') && motivos.length > 1) {
    errores.motivos = '"No respondió" no se puede combinar con otros motivos.';
  }

  if (detalle.length > MAXIMO_COMENTARIO) errores.detalle = `El detalle no puede superar ${MAXIMO_COMENTARIO} caracteres.`;

  if (Object.keys(errores).length) {
    return res.status(400).json({ message: 'Revisa el rechazo de la cotización.', errores });
  }

  req.body = { motivos, detalle: detalle || null };
  next();
}
