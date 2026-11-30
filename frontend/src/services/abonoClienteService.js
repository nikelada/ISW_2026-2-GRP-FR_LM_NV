import { api } from './api.js';

// Cotizaciones aceptadas por el cliente, con sus abonos, abono actual, mínimo y saldo pendiente
export const listar = () => api.get('/abonos-cliente');

// RF-08: { cotizacionId, monto, fecha: 'AAAA-MM-DD' }; responde la cotización con sus abonos y eventoConfirmado
// (si con este abono lo pagado llegó al 50% y el evento quedó confirmado)
export const registrar = (datos) => api.post('/abonos-cliente', datos);

// RF-08: envía al cliente por correo el comprobante de un abono; responde el número del comprobante y a qué correo se envió
export const enviarComprobante = (abonoId) => api.post(`/abonos-cliente/${abonoId}/comprobante`);

// RF-09: envía (o reenvía) al cliente el contrato de una cotización aceptada; responde { cotizacion, correo }
export const enviarContrato = (cotizacionId) => api.post(`/abonos-cliente/cotizaciones/${cotizacionId}/contrato`);

// RF-09: registra cuándo firmó el cliente el contrato { fechaFirma: 'AAAA-MM-DD' }; responde la cotización y
// eventoConfirmado (si ya había abonos que llegan al 50%)
export const firmarContrato = (cotizacionId, datos) => api.patch(`/abonos-cliente/cotizaciones/${cotizacionId}/firma`, datos);
