import { esFechaValida, esHoraValida } from './solicitud.middleware.js';

// Campos del evento que se pueden pedir cambiar
const VALIDADORES = {
  tipoEvento: (v) => (v.length <= 100 ? null : 'El tipo de evento no puede superar 100 caracteres.'),
  fecha: (v) => (esFechaValida(v) ? null : 'La fecha no es válida.'),
  horaInicio: (v) => (esHoraValida(v) ? null : 'La hora de inicio no es válida.'),
  horaFin: (v) => (esHoraValida(v) ? null : 'La hora de término no es válida.'),
  cantidadPersonas: (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? null : 'Debe ser un número entero mayor que cero.'),
  lugar: (v) => (v.length <= 255 ? null : 'El lugar no puede superar 255 caracteres.'),
  requerimientosTecnicos: (v) => (v.length <= 2000 ? null : 'Los requerimientos técnicos no pueden superar 2000 caracteres.')
};

function normalizar(campo, texto) {
  if (campo === 'cantidadPersonas') return Number(texto);
  if (campo === 'horaInicio' || campo === 'horaFin') return texto.slice(0, 5);
  return texto;
}

// Sirve para el motivo del cambio y el del rechazo
function errorMotivo(motivo, faltante) {
  if (!motivo) return faltante;
  if (motivo.length < 10) return 'El motivo debe tener al menos 10 caracteres.';
  if (motivo.length > 1000) return 'El motivo no puede superar 1000 caracteres.';
  if (!/\p{L}/u.test(motivo)) return 'El motivo debe incluir letras.';
  return null;
}

// body: { solicitudId, cambios: { campo: valorNuevo }, motivo }
export function validarSolicitudCambio(req, res, next) {
  const solicitudId = Number(req.body.solicitudId);
  const entrada = req.body.cambios;
  const motivo = String(req.body.motivo ?? '').trim();
  if (!Number.isInteger(solicitudId) || solicitudId <= 0) {
    return res.status(400).json({ message: 'Selecciona el evento que se quiere modificar.' });
  }
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
    return res.status(400).json({ message: 'Indica los datos que el cliente quiere cambiar.' });
  }

  const cambios = {};
  const errores = {};
  const conEspacio = ![undefined, null, ''].includes(entrada.espacioId);
  for (const [campo, valor] of Object.entries(entrada)) {
    // Si el nuevo lugar es un espacio, su nombre lo pone el servicio
    if (campo === 'lugar' && conEspacio) continue;
    // Id del espacio elegido como nuevo lugar
    if (campo === 'espacioId') {
      if (valor === null || valor === '') cambios.espacioId = null;
      else if (Number.isInteger(Number(valor)) && Number(valor) > 0) cambios.espacioId = Number(valor);
      else errores.lugar = 'Elige un lugar de la lista.';
      continue;
    }
    if (!(campo in VALIDADORES)) return res.status(400).json({ message: `El dato «${campo}» no se puede modificar.` });
    const texto = String(valor ?? '').trim();
    if (!texto) {
      errores[campo] = 'Indica el nuevo valor.';
      continue;
    }
    const error = VALIDADORES[campo](texto);
    if (error) errores[campo] = error;
    else cambios[campo] = normalizar(campo, texto);
  }
  const errorDelMotivo = errorMotivo(motivo, 'Indica el motivo del cambio.');
  if (errorDelMotivo) errores.motivo = errorDelMotivo;
  if (Object.keys(errores).length) return res.status(400).json({ message: 'Revisa los datos del cambio.', errores });
  if (!Object.keys(cambios).length) return res.status(400).json({ message: 'Indica al menos un dato a cambiar.' });

  req.body = { solicitudId, cambios, motivo };
  next();
}

// Aprobar con los factores que marcó gerencia, o rechazar con un motivo
export function validarRevision(req, res, next) {
  const { decision } = req.body;
  if (!['aprobar', 'rechazar'].includes(decision)) {
    return res.status(400).json({ message: 'La decisión debe ser aprobar o rechazar.' });
  }
  const motivoRechazo = decision === 'rechazar' ? String(req.body.motivoRechazo ?? '').trim() : null;
  const error = decision === 'rechazar' && errorMotivo(motivoRechazo, 'Indica por qué se rechaza.');
  if (error) return res.status(400).json({ message: 'Revisa el motivo del rechazo.', errores: { motivoRechazo: error } });
  req.body = {
    decision,
    motivoRechazo,
    revisionRecursos: req.body.revisionRecursos === true,
    revisionAnticipacion: req.body.revisionAnticipacion === true,
    revisionCosto: req.body.revisionCosto === true,
    revisionOtrosEventos: req.body.revisionOtrosEventos === true
  };
  next();
}
