const ETIQUETAS = {
  aprobado: 'Aprobado',
  completada: 'Completada',
  disponible: 'Disponible',
  en_uso: 'En uso',
  equipo: 'Equipo',
  espacio: 'Espacio',
  fuera_servicio: 'Fuera de servicio',
  mantencion: 'En mantenimiento',
  pagado: 'Pagado',
  pendiente: 'Pendiente',
  revision_gerencia: 'En revisión por Gerencia',
  vehiculo: 'Vehículo'
};

export function etiquetaValor(valor) {
  if (typeof valor !== 'string' || !valor.trim()) return '—';
  const normalizado = valor.trim();
  if (ETIQUETAS[normalizado]) return ETIQUETAS[normalizado];
  const legible = normalizado.replaceAll('_', ' ');
  return legible.charAt(0).toLocaleUpperCase('es') + legible.slice(1);
}
