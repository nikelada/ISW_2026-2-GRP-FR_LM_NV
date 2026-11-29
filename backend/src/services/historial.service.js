import { prisma } from '../config/prisma.js';
import * as clienteService from './cliente.service.js';
import { aRespuesta, INCLUIR_SOLICITUD } from './solicitud.service.js';

// Textos de los motivos de rechazo
const MOTIVOS_RECHAZO = {
  precio: 'Precio',
  otra_empresa: 'Seleccionó otra empresa',
  evento_cancelado: 'Canceló el evento',
  no_respondio: 'No respondió',
  otro: 'Otro'
};

// Estado de la última cotización de cada solicitud, con su total y por qué no se aceptó
async function resultadosDeCotizacion(solicitudIds) {
  const cotizaciones = await prisma.cotizacion.findMany({
    where: { solicitudId: { in: solicitudIds } },
    orderBy: { createdAt: 'desc' }
  });
  const resultados = new Map();
  for (const cotizacion of cotizaciones) {
    if (resultados.has(cotizacion.solicitudId)) continue;
    resultados.set(cotizacion.solicitudId, {
      estado: cotizacion.estado,
      total: cotizacion.total,
      motivos: cotizacion.motivosRechazo.map((motivo) => MOTIVOS_RECHAZO[motivo] || motivo),
      detalle: cotizacion.detalleRechazo
    });
  }
  return resultados;
}

// Todas las solicitudes y eventos del cliente, con sus cambios y lo que se aplicó
export async function historialDeCliente(clienteId) {
  const cliente = await clienteService.obtenerPorId(clienteId);
  const solicitudes = await prisma.solicitud.findMany({
    where: { clienteId },
    include: {
      ...INCLUIR_SOLICITUD,
      cambios: { orderBy: { createdAt: 'desc' } }
    },
    orderBy: { createdAt: 'desc' }
  });
  const cotizaciones = await resultadosDeCotizacion(solicitudes.map((solicitud) => solicitud.id));
  return {
    cliente,
    registros: solicitudes.map((solicitud) => ({ ...aRespuesta(solicitud), cotizacion: cotizaciones.get(solicitud.id) ?? null }))
  };
}
