import { useCallback, useEffect, useState } from 'react';
import EncabezadoPagina from '../components/EncabezadoPagina.jsx';
import Aviso from '../components/ui/Aviso.jsx';
import Boton from '../components/ui/Boton.jsx';
import Campo from '../components/ui/Campo.jsx';
import Panel from '../components/ui/Panel.jsx';
import Vacio from '../components/ui/Vacio.jsx';
import { useFetch } from '../hooks/useFetch.js';
import * as operacionesService from '../services/operacionesService.js';
import * as ubicacionesService from '../services/ubicacionesService.js';
import { etiquetaValor } from '../utils/etiquetas.js';

const RECURSO_VACIO = { nombre: '', tipo: 'espacio', categoria: '', ubicacion: '', estado: 'disponible' };
const ESTADOS_RECURSO = ['disponible', 'en_uso', 'mantencion', 'fuera_servicio'];
function agruparReservasEspacio(reservas = []) {
  const grupos = new Map();
  for (const reserva of reservas) {
    if (reserva.recurso.tipo !== 'espacio') continue;
    if (!grupos.has(reserva.recursoId)) {
      grupos.set(reserva.recursoId, reserva);
    }
  }
  return [...grupos.values()];
}

export default function UbicacionesPage() {
  const recursosFetch = useFetch(useCallback(() => ubicacionesService.listarRecursos(), []));
  const eventosFetch = useFetch(useCallback(() => operacionesService.listarEventos(), []));
  const [eventoId, setEventoId] = useState('');
  const eventoFetch = useFetch(
    useCallback(() => eventoId ? operacionesService.obtenerOperacion(eventoId) : Promise.resolve(null), [eventoId]),
    null
  );
  const [recursoForm, setRecursoForm] = useState(RECURSO_VACIO);
  const [recursoEditando, setRecursoEditando] = useState(null);
  const [filtrosDisponibilidad, setFiltrosDisponibilidad] = useState({
    fecha: '',
    horaInicio: '',
    horaFin: '',
    categoria: ''
  });
  const [consultaDisponibilidad, setConsultaDisponibilidad] = useState(null);
  const disponibilidadFetch = useFetch(
    useCallback(
      () => consultaDisponibilidad
        ? ubicacionesService.consultarDisponibilidad(consultaDisponibilidad)
        : Promise.resolve([]),
      [consultaDisponibilidad]
    ),
    []
  );
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const evento = eventoFetch.datos;
  const eventoSeleccionado = eventosFetch.datos.find((item) => String(item.id) === eventoId);
  const cerrado = evento?.cierre?.estado === 'aprobado';
  const periodoValido = Boolean(
    filtrosDisponibilidad.fecha
    && filtrosDisponibilidad.horaInicio
    && filtrosDisponibilidad.horaFin
    && filtrosDisponibilidad.horaInicio < filtrosDisponibilidad.horaFin
  );
  const disponibilidad = consultaDisponibilidad && !disponibilidadFetch.cargando
    ? disponibilidadFetch.datos
    : [];
  const consultaAplicada = consultaDisponibilidad;
  const consultaRealizada = Boolean(
    consultaDisponibilidad
    && !disponibilidadFetch.cargando
    && !disponibilidadFetch.error
  );

  useEffect(() => {
    if (!eventoId && eventosFetch.datos.length) {
      const primero = eventosFetch.datos[0];
      setEventoId(String(primero.id));
      setFiltrosDisponibilidad({
        fecha: primero.fecha || '',
        horaInicio: primero.horaInicio || '',
        horaFin: primero.horaFin || '',
        categoria: ''
      });
    }
  }, [eventoId, eventosFetch.datos]);

  useEffect(() => {
    if (!periodoValido) {
      setConsultaDisponibilidad(null);
      return;
    }

    const coincideConEvento = Boolean(
      eventoSeleccionado
      && filtrosDisponibilidad.fecha === eventoSeleccionado.fecha
      && filtrosDisponibilidad.horaInicio === eventoSeleccionado.horaInicio
      && filtrosDisponibilidad.horaFin === eventoSeleccionado.horaFin
    );
    setConsultaDisponibilidad({
      ...filtrosDisponibilidad,
      tipo: 'espacio',
      ...(coincideConEvento ? { solicitudId: eventoSeleccionado.id } : {})
    });
  }, [
    eventoSeleccionado?.fecha,
    eventoSeleccionado?.horaFin,
    eventoSeleccionado?.horaInicio,
    eventoSeleccionado?.id,
    filtrosDisponibilidad.categoria,
    filtrosDisponibilidad.fecha,
    filtrosDisponibilidad.horaFin,
    filtrosDisponibilidad.horaInicio,
    periodoValido
  ]);

  const consultaCoincideEvento = Boolean(
    evento
    && consultaAplicada?.solicitudId === evento.id
    && consultaAplicada.fecha === evento.fecha
    && consultaAplicada.horaInicio === evento.horaInicio
    && consultaAplicada.horaFin === evento.horaFin
    && filtrosDisponibilidad.fecha === consultaAplicada.fecha
    && filtrosDisponibilidad.horaInicio === consultaAplicada.horaInicio
    && filtrosDisponibilidad.horaFin === consultaAplicada.horaFin
    && filtrosDisponibilidad.categoria === consultaAplicada.categoria
  );
  const categorias = [...new Set(
    recursosFetch.datos.map((recurso) => recurso.categoria).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, 'es'));

  function seleccionarEvento(id) {
    setEventoId(id);
    const seleccionado = eventosFetch.datos.find((item) => String(item.id) === id);
    setFiltrosDisponibilidad({
      fecha: seleccionado?.fecha || '',
      horaInicio: seleccionado?.horaInicio || '',
      horaFin: seleccionado?.horaFin || '',
      categoria: ''
    });
    setConsultaDisponibilidad(null);
  }

  function cambiarFiltro(nombre, valor) {
    setFiltrosDisponibilidad((actual) => ({ ...actual, [nombre]: valor }));
    setConsultaDisponibilidad(null);
  }

  async function guardarRecurso(event) {
    event.preventDefault();
    setOcupado(true);
    setAviso(null);
    const datos = {
      ...recursoForm,
      nombre: recursoForm.nombre.trim(),
      categoria: recursoForm.categoria.trim(),
      ubicacion: recursoForm.ubicacion.trim()
    };
    try {
      if (recursoEditando) {
        await ubicacionesService.actualizarRecurso(recursoEditando, datos);
      } else {
        await ubicacionesService.crearRecurso(datos);
      }
      setRecursoForm(RECURSO_VACIO);
      setRecursoEditando(null);
      setAviso({ tipo: 'success', texto: recursoEditando ? 'Ubicación actualizada.' : 'Ubicación registrada.' });
      await Promise.all([recursosFetch.recargar(), disponibilidadFetch.recargar()]);
    } catch (error) {
      setAviso({ tipo: 'error', texto: error.message });
    } finally {
      setOcupado(false);
    }
  }

  async function reservar(recursoId) {
    if (!evento || !consultaCoincideEvento || cerrado) {
      setAviso({ tipo: 'error', texto: 'Para reservar, consulta la disponibilidad con la fecha y horario del evento confirmado seleccionado.' });
      return;
    }
    setOcupado(true);
    setAviso(null);
    try {
      await ubicacionesService.reservarRecurso(evento.id, recursoId);
      setAviso({ tipo: 'success', texto: 'Espacio reservado para el evento.' });
      await Promise.all([
        disponibilidadFetch.recargar(),
        eventoFetch.recargar(),
        eventosFetch.recargar(),
        recursosFetch.recargar()
      ]);
    } catch (error) {
      setAviso({ tipo: 'error', texto: error.message });
    } finally {
      setOcupado(false);
    }
  }

  const idsReservados = new Set(
    (evento?.reservasRecursos || [])
      .filter((reserva) => reserva.recurso.tipo === 'espacio')
      .map((reserva) => reserva.recursoId)
  );
  const idsAExcluir = consultaCoincideEvento ? idsReservados : new Set();
  const opcionesEvento = eventosFetch.datos.map((item) => (
    <option key={item.id} value={item.id}>
      #{item.id} · {item.cliente.nombre} · {item.fecha} {item.horaInicio}-{item.horaFin}
    </option>
  ));

  return (
    <>
      <EncabezadoPagina
        antetitulo="Gestión"
        titulo="Ubicaciones"
        descripcion="Administra los espacios de la empresa y asígnalos a eventos confirmados."
      />
      {aviso && <Aviso tipo={aviso.tipo} className="mb-4"><p>{aviso.texto}</p></Aviso>}
      {recursosFetch.error && <Aviso tipo="error" className="mb-4">{recursosFetch.error}</Aviso>}
      {eventosFetch.error && <Aviso tipo="error" className="mb-4">{eventosFetch.error}</Aviso>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <Panel>
          <h2 className="mb-4 text-xl font-bold">{recursoEditando ? 'Actualizar ubicación' : 'Registrar ubicación'}</h2>
          <form className="grid gap-3 md:grid-cols-2" onSubmit={guardarRecurso}>
            <Campo etiqueta="Nombre del espacio">
              <input required maxLength={150} value={recursoForm.nombre} onChange={(e) => setRecursoForm({ ...recursoForm, nombre: e.target.value })} />
            </Campo>
            <Campo etiqueta="Categoría">
              <input required maxLength={100} value={recursoForm.categoria} onChange={(e) => setRecursoForm({ ...recursoForm, categoria: e.target.value })} />
            </Campo>
            <Campo etiqueta="Dirección o ubicación">
              <input required maxLength={255} value={recursoForm.ubicacion} onChange={(e) => setRecursoForm({ ...recursoForm, ubicacion: e.target.value })} />
            </Campo>
            <Campo etiqueta="Estado">
              <select value={recursoForm.estado} onChange={(e) => setRecursoForm({ ...recursoForm, estado: e.target.value })}>
                {ESTADOS_RECURSO.map((estado) => <option key={estado} value={estado}>{etiquetaValor(estado)}</option>)}
              </select>
            </Campo>
            <div className="flex gap-2 md:col-span-2">
              <Boton type="submit" disabled={ocupado}>{recursoEditando ? 'Guardar cambios' : 'Agregar espacio'}</Boton>
              {recursoEditando && (
                <Boton variante="secundario" onClick={() => { setRecursoEditando(null); setRecursoForm(RECURSO_VACIO); }}>
                  Cancelar
                </Boton>
              )}
            </div>
          </form>

          {recursosFetch.datos.length === 0 && !recursosFetch.cargando
            ? <div className="mt-4"><Vacio>No hay espacios registrados.</Vacio></div>
            : (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr className="border-b border-stone-200 text-stone-500"><th className="p-2">Espacio</th><th className="p-2">Categoría</th><th className="p-2">Ubicación</th><th className="p-2">Estado</th><th className="p-2"></th></tr></thead>
                  <tbody>
                    {recursosFetch.datos.map((recurso) => (
                      <tr key={recurso.id} className="border-b border-stone-100">
                        <td className="p-2 font-semibold">{recurso.nombre}</td>
                        <td className="p-2">{etiquetaValor(recurso.categoria)}</td>
                        <td className="p-2">{recurso.ubicacion || 'Sin ubicación'}</td>
                        <td className="p-2">{etiquetaValor(recurso.estado)}</td>
                        <td className="p-2 text-right">
                          <Boton variante="enlace" onClick={() => {
                            setRecursoEditando(recurso.id);
                            setRecursoForm({
                              nombre: recurso.nombre,
                              tipo: recurso.tipo,
                              categoria: recurso.categoria || '',
                              ubicacion: recurso.ubicacion || '',
                              estado: recurso.estado
                            });
                          }}>Editar</Boton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </Panel>

        <div className="grid gap-4">
          <Panel>
            <Campo etiqueta="Evento confirmado">
              <select aria-label="Evento confirmado" value={eventoId} onChange={(e) => seleccionarEvento(e.target.value)}>
                <option value="">Seleccionar evento</option>
                {opcionesEvento}
              </select>
            </Campo>
            {eventosFetch.cargando && <p className="mt-3 text-sm text-stone-500">Cargando eventos…</p>}
            {!eventosFetch.cargando && eventosFetch.datos.length === 0 && <Vacio>No hay eventos confirmados disponibles.</Vacio>}
            {evento && <p className="mt-3 text-sm text-stone-600">{evento.fecha} · {evento.horaInicio}-{evento.horaFin} · {evento.lugar || 'Sin lugar'}</p>}
          </Panel>

          <Panel>
            <h2 className="mb-3 text-lg font-bold">Consultar disponibilidad de espacios</h2>
            {cerrado && <Aviso tipo="warning"><p>El cierre del evento ya fue aprobado; no se pueden modificar sus reservas.</p></Aviso>}
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <Campo etiqueta="Fecha">
                <input type="date" required value={filtrosDisponibilidad.fecha} onChange={(e) => cambiarFiltro('fecha', e.target.value)} />
              </Campo>
              <Campo etiqueta="Categoría">
                <select value={filtrosDisponibilidad.categoria} onChange={(e) => cambiarFiltro('categoria', e.target.value)}>
                  <option value="">Todas las categorías</option>
                  {categorias.map((categoria) => <option key={categoria} value={categoria}>{categoria}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Hora de inicio">
                <input type="time" required value={filtrosDisponibilidad.horaInicio} onChange={(e) => cambiarFiltro('horaInicio', e.target.value)} />
              </Campo>
              <Campo etiqueta="Hora de término">
                <input type="time" required value={filtrosDisponibilidad.horaFin} onChange={(e) => cambiarFiltro('horaFin', e.target.value)} />
              </Campo>
            </div>
            {!periodoValido && filtrosDisponibilidad.horaInicio && filtrosDisponibilidad.horaFin
              && filtrosDisponibilidad.horaInicio >= filtrosDisponibilidad.horaFin && (
              <p className="mb-3 text-sm text-amber-800">La hora de término debe ser posterior a la hora de inicio.</p>
            )}
            {periodoValido && disponibilidadFetch.cargando && (
              <p className="mb-3 text-sm text-stone-500" role="status">Consultando disponibilidad…</p>
            )}
            {disponibilidadFetch.error && (
              <Aviso tipo="error" className="mb-3">{disponibilidadFetch.error}</Aviso>
            )}
            {evento && !consultaCoincideEvento && consultaAplicada && (
              <p className="mb-3 text-sm text-amber-800">
                Para reservar, consulta con la fecha y horario del evento confirmado seleccionado.
              </p>
            )}
            {evento && agruparReservasEspacio(evento.reservasRecursos).length > 0 && (
              <ul className="mb-4 grid gap-2">
                {agruparReservasEspacio(evento.reservasRecursos).map((reserva) => (
                  <li key={reserva.id} className="rounded border border-stone-200 p-3 text-sm">
                    <strong>{reserva.recurso.nombre}</strong> · {reserva.recurso.ubicacion || 'Ubicación no registrada'}
                    <span className="block text-stone-500">{reserva.devueltoEn ? 'Devuelto' : 'Reservado para este evento'}</span>
                  </li>
                ))}
              </ul>
            )}
            {disponibilidad.length > 0 && (
              <ul className="grid gap-2">
                {disponibilidad.filter((recurso) => !idsAExcluir.has(recurso.id)).map((recurso) => (
                  <li key={recurso.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-stone-200 p-3 text-sm">
                    <span>
                      <strong>{recurso.nombre}</strong>
                      <span className="block text-stone-500">{etiquetaValor(recurso.categoria)} · {recurso.ubicacion || 'Ubicación no registrada'}</span>
                      {recurso.motivo && <span className="block text-amber-800">{recurso.motivo}</span>}
                    </span>
                    <span className={recurso.disponible ? 'font-semibold text-teal-800' : 'font-semibold text-stone-500'}>{recurso.disponible ? 'Disponible' : 'No disponible'}</span>
                    {recurso.disponible && consultaCoincideEvento && !cerrado && (
                      <Boton disabled={ocupado} onClick={() => reservar(recurso.id)}>Reservar</Boton>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {consultaRealizada && disponibilidad.length === 0 && <p className="text-sm text-stone-500">No se encontraron espacios que coincidan con el filtro.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
