import { useCallback, useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import EncabezadoPagina from '../components/EncabezadoPagina.jsx';
import Antetitulo from '../components/ui/Antetitulo.jsx';
import Aviso from '../components/ui/Aviso.jsx';
import Boton from '../components/ui/Boton.jsx';
import Vacio from '../components/ui/Vacio.jsx';
import Panel from '../components/ui/Panel.jsx';
import { useFetch } from '../hooks/useFetch.js';
import * as inventarioService from '../services/inventarioService.js';
import * as tipoEventoService from '../services/tipoEventoService.js';

const FILA_VACIA = { inventarioId: '', cantidad: '' };

const columnas = [
  { campo: 'nombre', titulo: 'Tipo de evento', render: (t) => <strong>{t.nombre}</strong> },
  {
    campo: 'incluye',
    titulo: 'Incluye del inventario',
    render: (t) => (t.incluye.length
      ? `${t.incluye.length} ${t.incluye.length === 1 ? 'objeto' : 'objetos'}`
      : <span className="text-xs text-amber-700">Sin objetos</span>)
  }
];

// Tipos de evento y los objetos del inventario que incluye cada uno
export default function TiposEventoPage() {
  const { datos: tipos, cargando, error, recargar } = useFetch(useCallback(() => tipoEventoService.listar(), []));
  const { datos: inventario } = useFetch(useCallback(() => inventarioService.listar(), []));
  const [seleccionadoId, setSeleccionadoId] = useState(null);
  const [nombre, setNombre] = useState('');
  const [errorNombre, setErrorNombre] = useState('');
  const [aviso, setAviso] = useState(null);
  const seleccionado = tipos.find((t) => t.id === seleccionadoId) || null;

  function seleccionar(tipo) {
    setSeleccionadoId(tipo.id);
    setAviso(null);
  }

  async function agregarTipo(event) {
    event.preventDefault();
    setErrorNombre('');
    try {
      const tipo = await tipoEventoService.crear(nombre);
      setNombre('');
      await recargar();
      setSeleccionadoId(tipo.id);
      setAviso({ tipo: 'success', texto: `Tipo «${tipo.nombre}» agregado. Ahora elige qué objetos incluye.` });
    } catch (e) {
      // Si ya existía, se abre ese
      if (e.data?.tipoExistente) {
        setNombre('');
        setSeleccionadoId(e.data.tipoExistente.id);
        setAviso({ tipo: 'warning', texto: e.message });
      } else {
        setErrorNombre(e.data?.errores?.nombre || e.message);
      }
    }
  }

  async function alGuardar(tipo) {
    await recargar();
    setAviso({ tipo: 'success', texto: `Se guardó lo que incluye «${tipo.nombre}».` });
  }

  return (
    <>
      <EncabezadoPagina
        antetitulo="Solicitudes"
        titulo="Tipos de evento"
        descripcion="Cada tipo de evento indica qué objetos del inventario incluye. Al elegir el tipo, la solicitud guarda su propia copia, así que editar la lista no cambia las que ya la tienen."
      />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <Panel>
          <form className="grid gap-1.5 border-b border-stone-200 p-3.5" onSubmit={agregarTipo} noValidate>
            <div className="flex gap-2.5">
              <input type="text" aria-label="Nuevo tipo de evento" placeholder="Nuevo tipo de evento, ej.: Bautizo" maxLength={100} value={nombre} onChange={(e) => setNombre(e.target.value)} />
              <Boton type="submit" variante="secundario" className="shrink-0">Agregar tipo</Boton>
            </div>
            {errorNombre && <span className="text-xs font-medium text-red-700">{errorNombre}</span>}
          </form>
          {error && <Aviso tipo="error" className="m-3.5">{error}</Aviso>}
          {cargando && !tipos.length
            ? <Vacio>Cargando…</Vacio>
            : (!error || tipos.length > 0) && <DataTable columnas={columnas} datos={tipos} vacio="No hay tipos de evento." seleccionadoId={seleccionadoId} onSeleccionar={seleccionar} />}
        </Panel>

        <Panel lateral>
          {aviso && <Aviso tipo={aviso.tipo}><p>{aviso.texto}</p></Aviso>}
          {seleccionado ? (
            <EditorInventario key={seleccionado.id} tipo={seleccionado} inventario={inventario} onGuardado={alGuardar} />
          ) : (
            <>
              <Antetitulo>Detalle</Antetitulo>
              <Vacio>Selecciona un tipo de evento para elegir qué objetos del inventario incluye.</Vacio>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}

// Lista editable de objetos y cantidades. Se guarda todo junto
function EditorInventario({ tipo, inventario, onGuardado }) {
  const [filas, setFilas] = useState(() => tipo.incluye.map(({ inventarioId, cantidad }) => ({ inventarioId: String(inventarioId), cantidad: String(cantidad) })));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const categorias = [...new Set(inventario.map((objeto) => objeto.categoria))];
  const elegidos = new Set(filas.map((fila) => fila.inventarioId));

  const cambiar = (indice, datos) => setFilas((actuales) => actuales.map((fila, i) => (i === indice ? { ...fila, ...datos } : fila)));

  async function guardar() {
    setGuardando(true);
    setError('');
    try {
      // Las filas que quedaron en blanco no se envían
      const items = filas.filter((fila) => fila.inventarioId || fila.cantidad);
      const guardado = await tipoEventoService.actualizarInventario(tipo.id, items);
      onGuardado(guardado);
    } catch (e) {
      setError(e.data?.errores?.items || e.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <Antetitulo className="mb-2">Tipo de evento</Antetitulo>
      <h2 className="mb-1 text-xl font-bold">{tipo.nombre}</h2>
      <p className="mb-4 text-xs text-stone-500">Objetos del inventario que incluye este tipo de evento.</p>

      {filas.length ? (
        <ul className="mb-3 grid gap-2" aria-label="Objetos incluidos">
          {filas.map((fila, indice) => {
            const objeto = inventario.find((o) => String(o.id) === fila.inventarioId);
            return (
              <li key={indice} className="grid gap-1 rounded-md border border-stone-200 p-2.5">
                <div className="flex items-center gap-2">
                  <select aria-label="Objeto" value={fila.inventarioId} onChange={(e) => cambiar(indice, { inventarioId: e.target.value })}>
                    <option value="">Selecciona un objeto</option>
                    {categorias.map((categoria) => (
                      <optgroup key={categoria} label={categoria}>
                        {inventario.filter((o) => o.categoria === categoria).map((o) => (
                          <option key={o.id} value={o.id} disabled={elegidos.has(String(o.id)) && String(o.id) !== fila.inventarioId}>{o.nombre}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <input type="number" aria-label="Cantidad" className="w-20 shrink-0" min="1" max={objeto?.stock} step="1" placeholder="Cant." value={fila.cantidad} onChange={(e) => cambiar(indice, { cantidad: e.target.value })} />
                  <Boton variante="enlace" className="shrink-0" onClick={() => setFilas((actuales) => actuales.filter((_, i) => i !== indice))}>Quitar</Boton>
                </div>
                {objeto && <span className="text-xs text-stone-500">En stock: {objeto.stock}</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mb-3 rounded-md bg-stone-50 px-3 py-2 text-sm text-stone-500">Todavía no incluye objetos.</p>
      )}

      <Boton variante="enlace" className="mb-4" onClick={() => setFilas((actuales) => [...actuales, FILA_VACIA])}>+ Agregar objeto</Boton>
      {error && <Aviso tipo="error"><p>{error}</p></Aviso>}
      <Boton className="w-full" disabled={guardando} onClick={guardar}>
        <span>{guardando ? 'Guardando…' : 'Guardar'}</span><span aria-hidden="true">→</span>
      </Boton>
    </>
  );
}
