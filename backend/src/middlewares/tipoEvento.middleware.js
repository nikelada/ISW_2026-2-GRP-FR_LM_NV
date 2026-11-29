// Limpia el nombre y deja la primera letra en mayúscula
export function validarTipoEvento(req, res, next) {
  const nombre = String(req.body.nombre ?? '').trim().replace(/\s+/g, ' ');
  let error = null;
  if (!nombre) error = 'Escribe el nombre del tipo de evento.';
  else if (nombre.length < 3) error = 'El nombre debe tener al menos 3 caracteres.';
  else if (nombre.length > 100) error = 'El nombre no puede superar 100 caracteres.';
  else if (!/\p{L}/u.test(nombre)) error = 'El nombre debe incluir letras.';
  if (error) return res.status(400).json({ message: 'Revisa el tipo de evento.', errores: { nombre: error } });

  req.body = { nombre: nombre[0].toUpperCase() + nombre.slice(1) };
  next();
}

const MAXIMO_OBJETOS = 50;
const MAXIMO_CANTIDAD = 10000;

// Lo que incluye un tipo de evento. Puede ir vacío
export function validarInventarioTipo(req, res, next) {
  const { items } = req.body;
  let error = null;
  if (!Array.isArray(items)) error = 'Indica los objetos del inventario.';
  else if (items.length > MAXIMO_OBJETOS) error = `No se pueden incluir más de ${MAXIMO_OBJETOS} objetos.`;
  else if (items.some((item) => !Number.isInteger(Number(item?.inventarioId)) || Number(item.inventarioId) <= 0)) error = 'Elige cada objeto de la lista.';
  else if (items.some((item) => !Number.isInteger(Number(item.cantidad)) || Number(item.cantidad) <= 0)) error = 'Cada cantidad debe ser un número entero mayor que cero.';
  else if (items.some((item) => Number(item.cantidad) > MAXIMO_CANTIDAD)) error = `La cantidad no puede superar ${MAXIMO_CANTIDAD}.`;
  else if (new Set(items.map((item) => Number(item.inventarioId))).size !== items.length) error = 'Un objeto está repetido.';
  if (error) return res.status(400).json({ message: 'Revisa los objetos del tipo de evento.', errores: { items: error } });

  req.body = { items: items.map((item) => ({ inventarioId: Number(item.inventarioId), cantidad: Number(item.cantidad) })) };
  next();
}
