import { api } from './api.js';

// Cotizaciones aceptadas por el cliente, con sus abonos, abono actual, mínimo y saldo pendiente
export const listar = () => api.get('/abonos-cliente');

// RF-08: { cotizacionId, monto, fecha: 'AAAA-MM-DD' }; responde la cotización y si el evento quedó confirmado
export const registrar = (datos) => api.post('/abonos-cliente', datos);

// RF-08: envía al cliente por correo el comprobante de un abono; responde el número del comprobante y a qué correo se envió
export const enviarComprobante = (abonoId) => api.post(`/abonos-cliente/${abonoId}/comprobante`);
