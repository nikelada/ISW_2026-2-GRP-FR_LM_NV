import nodemailer from 'nodemailer';
import { CORREO_CLAVE, CORREO_USUARIO } from '../config/configEnv.js';

let transporte = null;
let avisoSinConfigurar = false;

function obtenerTransporte() {
  if (!CORREO_USUARIO || !CORREO_CLAVE) return null;
  transporte ??= nodemailer.createTransport({ service: 'gmail', auth: { user: CORREO_USUARIO, pass: CORREO_CLAVE } });
  return transporte;
}

// Si falla solo se anota en la consola
export async function enviarCorreo({ para, asunto, texto, html }) {
  const transporteActual = obtenerTransporte();
  if (!transporteActual) {
    if (!avisoSinConfigurar) console.log('Correo sin configurar (CORREO_USUARIO y CORREO_CLAVE en el .env): no se avisa a los clientes.');
    avisoSinConfigurar = true;
    return false;
  }
  if (!para) return false;
  try {
    await transporteActual.sendMail({ from: `"NES Eventos" <${CORREO_USUARIO}>`, to: para, subject: asunto, text: texto, html });
    return true;
  } catch (error) {
    console.error(`No se pudo enviar el correo a ${para}:`, error.message);
    return false;
  }
}
