const TIPOS_PRECIO = ['fijo', 'por_hora'];
const PRECIO_MAXIMO = 10000000;
const MENSAJE_PRECIO = 'El precio debe ser un entero entre 1 y 10.000.000.';
const MAXIMO_OBJETOS = 50;
const MAXIMO_CANTIDAD = 10000;

function precioEnteroPositivo(valor) {
  const texto = String(valor ?? '').trim();
  if (!/^\d+$/.test(texto)) return null;
  const precio = Number(texto);
  return Number.isSafeInteger(precio) && precio > 0 && precio <= PRECIO_MAXIMO ? precio : null;
}

function textoOpcional(valor) {
  const texto = String(valor ?? '').trim();
  return texto || null;
}

function datosBase(req) {
  return {
    tipoServicioId: Number(req.body.tipoServicioId),
    nombre: String(req.body.nombre || '').trim(),
    descripcion: textoOpcional(req.body.descripcion)
  };
}

function validarBase(datos) {
  const errores = {};
  if (!Number.isInteger(datos.tipoServicioId) || datos.tipoServicioId <= 0) {
    errores.tipoServicioId = 'Selecciona un tipo de servicio válido.';
  }
  if (!datos.nombre) errores.nombre = 'El nombre es obligatorio.';
  else if (datos.nombre.length > 150) errores.nombre = 'El nombre no puede superar 150 caracteres.';
  if (!datos.descripcion) errores.descripcion = 'La descripción es obligatoria.';
  else if (datos.descripcion.length > 1000) {
    errores.descripcion = 'La descripción no puede superar 1000 caracteres.';
  }
  return errores;
}

// Objetos del inventario que incluye el servicio. Mismas reglas que validarInventarioTipo (tipos de evento)
function errorItems(items) {
  if (!Array.isArray(items)) return 'Indica los objetos del inventario.';
  if (items.length > MAXIMO_OBJETOS) return `No se pueden incluir más de ${MAXIMO_OBJETOS} objetos.`;
  if (items.some((item) => !Number.isInteger(Number(item?.inventarioId)) || Number(item.inventarioId) <= 0)) return 'Elige cada objeto de la lista.';
  if (items.some((item) => !Number.isInteger(Number(item.cantidad)) || Number(item.cantidad) <= 0)) return 'Cada cantidad debe ser un número entero mayor que cero.';
  if (items.some((item) => Number(item.cantidad) > MAXIMO_CANTIDAD)) return `La cantidad no puede superar ${MAXIMO_CANTIDAD}.`;
  if (new Set(items.map((item) => Number(item.inventarioId))).size !== items.length) return 'Un objeto está repetido.';
  return null;
}

const aItems = (items) => items.map((item) => ({ inventarioId: Number(item.inventarioId), cantidad: Number(item.cantidad) }));

// Al registrar un servicio se crea inmediatamente su primera versión vigente.
export function validarServicio(req, res, next) {
  const datos = datosBase(req);
  const tipoPrecio = String(req.body.tipoPrecio || '').trim();
  const precio = precioEnteroPositivo(req.body.precio);
  const activo = req.body.activo === undefined ? true : req.body.activo;
  // Puede registrarse sin objetos
  const items = req.body.items === undefined ? [] : req.body.items;
  const errores = validarBase(datos);

  if (typeof activo !== 'boolean') errores.activo = 'El estado activo debe ser verdadero o falso.';
  const errorObjetos = errorItems(items);
  if (errorObjetos) errores.items = errorObjetos;
  if (!TIPOS_PRECIO.includes(tipoPrecio)) errores.tipoPrecio = 'El tipo de precio debe ser fijo o por_hora.';
  if (precio === null) errores.precio = MENSAJE_PRECIO;

  if (Object.keys(errores).length) {
    return res.status(400).json({ message: 'Revisa los datos del servicio.', errores });
  }

  req.body = { ...datos, activo, tipoPrecio, precio, items: aItems(items) };
  next();
}

// Los cambios de precio y modalidad se tramitan mediante CambioServicio.
export function validarActualizacionServicio(req, res, next) {
  if (Object.hasOwn(req.body, 'precio') || Object.hasOwn(req.body, 'tipoPrecio')) {
    return res.status(409).json({
      message: 'Los cambios de precio o tipo de precio requieren aprobación de Gerencia.'
    });
  }
  // Así un PUT que no traiga activo no reactiva el servicio sin querer
  if (Object.hasOwn(req.body, 'activo')) {
    return res.status(400).json({
      message: 'El estado del servicio se cambia con PATCH /api/servicios/:id/desactivar o /activar.'
    });
  }

  const datos = datosBase(req);
  const errores = validarBase(datos);
  // Si no vienen items, los objetos incluidos no se tocan
  const { items } = req.body;
  const errorObjetos = items === undefined ? null : errorItems(items);
  if (errorObjetos) errores.items = errorObjetos;
  if (Object.keys(errores).length) {
    return res.status(400).json({ message: 'Revisa los datos del servicio.', errores });
  }

  req.body = items === undefined ? datos : { ...datos, items: aItems(items) };
  next();
}

// Se permite proponer uno o ambos valores; el servicio completa el valor que
// falte usando la versión vigente.
export function validarCambioServicio(req, res, next) {
  const incluyePrecio = Object.hasOwn(req.body, 'precio');
  const incluyeTipoPrecio = Object.hasOwn(req.body, 'tipoPrecio');
  const errores = {};
  const datos = {};

  if (!incluyePrecio && !incluyeTipoPrecio) {
    return res.status(400).json({ message: 'Indica un nuevo precio o tipo de precio.' });
  }

  if (incluyePrecio) {
    const precio = precioEnteroPositivo(req.body.precio);
    if (precio === null) errores.precio = MENSAJE_PRECIO;
    else datos.precio = precio;
  }

  if (incluyeTipoPrecio) {
    const tipoPrecio = String(req.body.tipoPrecio || '').trim();
    if (!TIPOS_PRECIO.includes(tipoPrecio)) errores.tipoPrecio = 'El tipo de precio debe ser fijo o por_hora.';
    else datos.tipoPrecio = tipoPrecio;
  }

  if (Object.keys(errores).length) {
    return res.status(400).json({ message: 'Revisa los datos del cambio.', errores });
  }

  req.body = datos;
  next();
}
