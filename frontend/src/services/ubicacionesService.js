import { api } from './api.js';

function consultaDisponibilidad(consulta) {
  const parametros = Object.fromEntries(
    Object.entries(consulta).filter(([, valor]) => valor !== undefined && valor !== null && valor !== '')
  );
  return new URLSearchParams(parametros).toString();
}

export const listarRecursos = () => api.get('/ubicaciones/recursos');
export const crearRecurso = (datos) => api.post('/ubicaciones/recursos', datos);
export const actualizarRecurso = (id, datos) => api.put(`/ubicaciones/recursos/${id}`, datos);
export const consultarDisponibilidad = (consulta) =>
  api.get(`/ubicaciones/recursos/disponibilidad?${consultaDisponibilidad(consulta)}`);
export const reservarRecurso = (eventoId, recursoId) =>
  api.post(`/ubicaciones/eventos/${eventoId}/reservas`, { recursoId });
