import { api } from './api.js';

export function listar({ estado = '', solicitudId = '' } = {}) {
  const params = new URLSearchParams();
  if (estado) params.set('estado', estado);
  if (solicitudId) params.set('solicitudId', solicitudId);
  const query = params.toString();
  return api.get(`/cotizaciones${query ? `?${query}` : ''}`);
}

// Solicitudes registradas, con la fecha habilitada y sin cotización activa
export const listarPorCotizar = () => api.get('/cotizaciones/por-cotizar');

export const obtener = (id) => api.get(`/cotizaciones/${id}`);

// Muestra el detalle y el total sin guardar
export const calcular = (datos) => api.post('/cotizaciones/calcular', datos);

export const crear = (datos) => api.post('/cotizaciones', datos);

// RF-10: Gerencia aprueba una cotización en revisión
export const aprobar = (id) => api.patch(`/cotizaciones/${id}/aprobar`);

// RF-10: Gerencia solicita modificaciones { motivos: [...], comentario }
export const solicitarModificaciones = (id, datos) => api.patch(`/cotizaciones/${id}/solicitar-modificaciones`, datos);

// RF-10: Producción y Comercial envía (o reenvía) al cliente por correo la cotización aprobada.
// Responde { cotizacion, correo }
export const enviar = (id) => api.patch(`/cotizaciones/${id}/enviar`);

// RF-10: Producción y Comercial registra que el cliente aceptó la cotización que se le envió
export const aceptar = (id) => api.patch(`/cotizaciones/${id}/aceptar`);

// RF-10: el cliente no aceptó la cotización que se le envió { motivos: [...], detalle? }
export const rechazar = (id, datos) => api.patch(`/cotizaciones/${id}/rechazar`, datos);
