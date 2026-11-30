import Vacio from './ui/Vacio.jsx';

// Tabla genérica, solo dibuja las filas que le pasen
export default function DataTable({ columnas, datos, vacio, seleccionadoId, onSeleccionar }) {
  if (!datos.length) return <Vacio>{vacio}</Vacio>;

  return (
    // Si no cabe se desplaza de lado, sin pasar por encima del panel
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {columnas.map((c) => (
              <th key={c.campo} className="border-b border-stone-200 px-2.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-stone-500 xl:px-3.5">
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {datos.map((fila) => {
            const seleccionada = fila.id === seleccionadoId;
            return (
              <tr
                key={fila.id}
                aria-selected={seleccionada}
                className={`border-b border-stone-100 last:border-0 ${seleccionada ? 'bg-teal-50' : ''} ${onSeleccionar ? 'cursor-pointer hover:bg-stone-50' : ''}`}
                onClick={onSeleccionar ? () => onSeleccionar(fila) : undefined}
              >
                {columnas.map((c) => (
                  <td key={c.campo} className={`px-2.5 py-3 align-middle xl:px-3.5 ${c.className || ''}`}>{c.render ? c.render(fila) : fila[c.campo]}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
