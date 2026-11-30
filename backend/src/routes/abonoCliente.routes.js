import { Router } from 'express';
import * as abonoClienteController from '../controllers/abonoCliente.controller.js';
import { validarAbonoCliente, validarConfirmacion } from '../middlewares/abonoCliente.middleware.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { validarId } from '../middlewares/id.middleware.js';
import { autorizarRol, ROLES_PRODUCCION } from '../middlewares/rol.middleware.js';

// RF-08 y RF-09: los abonos, el contrato y la confirmación del evento los maneja Producción y Comercial
const router = Router();
router.use(requireAuth, autorizarRol(ROLES_PRODUCCION));
router.get('/', abonoClienteController.listar);
router.post('/', validarAbonoCliente, abonoClienteController.registrar);
// RF-08: envía al cliente el comprobante de un abono (:id es el abono)
router.post('/:id/comprobante', validarId, abonoClienteController.enviarComprobante);
// RF-09: envía (o reenvía) el contrato y confirma el evento (:id es la cotización)
router.post('/cotizaciones/:id/contrato', validarId, abonoClienteController.enviarContrato);
router.patch('/cotizaciones/:id/confirmar', validarId, validarConfirmacion, abonoClienteController.confirmarEvento);

export default router;
