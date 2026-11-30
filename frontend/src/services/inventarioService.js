import { api } from './api.js';

function consultaDisponibilidad(consulta) {
  const parametros = Object.fromEntries(
    Object.entries(consulta).filter(([, valor]) => valor !== undefined && valor !== null && valor !== '')
  );
  return new URLSearchParams(parametros).toString();
}

export const listar = () => api.get('/inventario');
export const crear = (datos) => api.post('/inventario', datos);
export const actualizar = (id, datos) => api.put(`/inventario/${id}`, datos);
export const eliminar = (id) => api.delete(`/inventario/${id}`);
export const consultarDisponibilidad = (consulta) =>
  api.get(`/inventario/disponibilidad?${consultaDisponibilidad(consulta)}`);
export const reservar = (inventarioId, solicitudId, cantidad) =>
  api.post(`/inventario/${inventarioId}/reservas`, { solicitudId, cantidad });
export const reducirReserva = (inventarioId, solicitudId, cantidad = 1) =>
  api.patch(`/inventario/${inventarioId}/reservas/reducir`, { solicitudId, cantidad });
export const devolverReserva = (reservaId) =>
  api.patch(`/inventario/reservas/${reservaId}/devolucion`);
export const devolverReservasGrupo = (solicitudId, inventarioId) =>
  api.patch('/inventario/reservas/devolucion-grupo', { solicitudId, inventarioId });
export const listarVehiculos = () => api.get('/inventario/vehiculos');
export const crearVehiculo = (datos) => api.post('/inventario/vehiculos', datos);
export const actualizarVehiculo = (id, datos) => api.put(`/inventario/vehiculos/${id}`, datos);
export const consultarDisponibilidadVehiculos = (consulta) =>
  api.get(`/inventario/vehiculos/disponibilidad?${consultaDisponibilidad(consulta)}`);
export const reservarVehiculo = (vehiculoId, solicitudId) =>
  api.post(`/inventario/vehiculos/${vehiculoId}/reservas`, { solicitudId });