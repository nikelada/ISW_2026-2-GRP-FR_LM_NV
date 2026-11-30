import { Router } from 'express';
import * as abonoClienteController from '../controllers/abonoCliente.controller.js';
import { validarAbonoCliente, validarFirma } from '../middlewares/abonoCliente.middleware.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { validarId } from '../middlewares/id.middleware.js';
import { autorizarRol, ROLES_PRODUCCION } from '../middlewares/rol.middleware.js';

// RF-08 y RF-09: los abonos y el contrato los maneja Producción y Comercial
const router = Router();
router.use(requireAuth, autorizarRol(ROLES_PRODUCCION));
router.get('/', abonoClienteController.listar);
router.post('/', validarAbonoCliente, abonoClienteController.registrar);
// RF-08: envía al cliente el comprobante de un abono (:id es el abono)
router.post('/:id/comprobante', validarId, abonoClienteController.enviarComprobante);
// RF-09: envía (o reenvía) el contrato y registra que el cliente lo firmó (:id es la cotización). El evento
// se confirma con el contrato firmado y lo pagado en el 50%
router.post('/cotizaciones/:id/contrato', validarId, abonoClienteController.enviarContrato);
router.patch('/cotizaciones/:id/firma', validarId, validarFirma, abonoClienteController.firmarContrato);

export default router;
