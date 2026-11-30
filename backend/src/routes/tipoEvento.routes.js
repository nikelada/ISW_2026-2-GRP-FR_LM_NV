import { Router } from 'express';
import * as tipoEventoController from '../controllers/tipoEvento.controller.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { autorizarRol, ROLES_PRODUCCION } from '../middlewares/rol.middleware.js';
import { validarId } from '../middlewares/id.middleware.js';
import { validarInventarioTipo, validarTipoEvento } from '../middlewares/tipoEvento.middleware.js';

// Todos ven la lista, solo Producción la cambia
const router = Router();
router.use(requireAuth);
router.get('/', tipoEventoController.listar);
router.post('/', autorizarRol(ROLES_PRODUCCION), validarTipoEvento, tipoEventoController.crear);
router.put('/:id/inventario', autorizarRol(ROLES_PRODUCCION), validarId, validarInventarioTipo, tipoEventoController.actualizarInventario);

export default router;
