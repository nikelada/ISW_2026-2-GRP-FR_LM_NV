import { useCallback, useEffect, useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import EncabezadoPagina from '../components/EncabezadoPagina.jsx';
import EstadoBadge from '../components/EstadoBadge.jsx';
import ListaCambios from '../components/ListaCambios.jsx';
import ResultadoDisponibilidad from '../components/ResultadoDisponibilidad.jsx';
import SelectorLugar, { textoEspacio } from '../components/SelectorLugar.jsx';
import SelectorTipoEvento, { textoIncluye } from '../components/SelectorTipoEvento.jsx';
import Antetitulo from '../components/ui/Antetitulo.jsx';
import Aviso from '../components/ui/Aviso.jsx';
import Boton from '../components/ui/Boton.jsx';
import Campo from '../components/ui/Campo.jsx';
import ListaDatos from '../components/ui/ListaDatos.jsx';
import Panel from '../components/ui/Panel.jsx';
import Vacio from '../components/ui/Vacio.jsx';
import { useFetch } from '../hooks/useFetch.js';
import * as calendarioService from '../services/calendarioService.js';
import * as cambioService from '../services/cambioService.js';
import * as clienteService from '../services/clienteService.js';
import * as solicitudService from '../services/solicitudService.js';
import * as servicioService from '../services/servicioService.js';
import { fechaMinima, formatearFecha, formatearHorario } from '../utils/fechas.js';
import { esProduccion } from '../utils/roles.js';

// Lo que pasa con la solicitud después de guardarla
function textoGuardada({ codigo, faltantes, fechaHabilitada }) {
  // Cuáles faltan se ve en la lista del detalle
  const faltan = faltantes.length === 1 ? 'Falta 1 dato' : `Faltan ${faltantes.length} datos`;
  if (faltantes.length) return `Solicitud ${codigo} guardada como pendiente. ${faltan} para registrarla.`;
  if (!fechaHabilitada) return `Solicitud ${codigo} guardada y registrada. Ahora hay que revisar y habilitar la fecha.`;
  return `Solicitud ${codigo} guardada y registrada, con la fecha habilitada.`;
}

const VACIO = { clienteId: '', tipoEvento: '', fecha: '', horaInicio: '', horaFin: '', cantidadPersonas: '', lugar: '', espacioId: '', requerimientosTecnicos: '' };

const formatoPrecio = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0
});

const LABEL_TIPO_PRECIO = {
  fijo: 'precio fijo',
  por_hora: 'por hora'
};

function textoPrecioServicio(version) {
  if (!version) return 'Precio pendiente';
  return `${formatoPrecio.format(version.precio)} ${LABEL_TIPO_PRECIO[version.tipoPrecio] || version.tipoPrecio}`;
}

const sinDato = (texto = '—') => <span className="text-xs text-amber-700">{texto}</span>;

const columnas = [
  { campo: 'codigo', titulo: 'Código', className: 'whitespace-nowrap text-stone-500' },
  {
    campo: 'cliente',
    titulo: 'Cliente',
    render: (s) => (
      <>
        <strong>{s.cliente.nombre}</strong>
        <small className="block text-stone-500">{s.tipoEvento || sinDato('Sin tipo de evento')}</small>
      </>
    )
  },
  {
    campo: 'fecha',
    titulo: 'Fecha y horario',
    className: 'whitespace-nowrap',
    render: (s) => (
      <>
        {s.fecha ? formatearFecha(s.fecha) : sinDato('Sin fecha')}
        <small className="block text-stone-500">{formatearHorario(s) || sinDato('Sin horario')}</small>
      </>
    )
  },
  {
    campo: 'lugar',
    titulo: 'Lugar',
    render: (s) => (
      <>
        {s.lugar || sinDato('Sin lugar')}
        <small className="block text-stone-500">{s.cantidadPersonas ? `${s.cantidadPersonas} personas` : sinDato('Sin cantidad')}</small>
      </>
    )
  },
  { campo: 'estado', titulo: 'Estado', render: (s) => <EstadoBadge estado={s.estado} fechaHabilitada={s.fechaHabilitada} /> }
];

function aFormulario(solicitud) {
  return Object.fromEntries(Object.keys(VACIO).map((campo) => [campo, solicitud[campo] ?? '']));
}

// Solicitudes de eventos (siempre van asociadas a un cliente)
export default function SolicitudesPage({ user, params, onNavegar }) {
  const puedeEditar = esProduccion(user);
  const [filtro, setFiltro] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const { datos: solicitudes, cargando, error, recargar } = useFetch(useCallback(() => solicitudService.listar(filtro), [filtro]));
  const texto = busqueda.trim().toLowerCase();
  const visibles = texto
    ? solicitudes.filter((s) => `${s.codigo} ${s.cliente.nombre} ${s.tipoEvento || ''}`.toLowerCase().includes(texto))
    : solicitudes;
  const { datos: clientes } = useFetch(useCallback(() => clienteService.listar(), []));
  const { datos: serviciosDisponibles, error: errorServicios } = useFetch(useCallback(() => servicioService.listar(), []));

  const [seleccionada, setSeleccionada] = useState(null);
  const [modo, setModo] = useState(puedeEditar && params.get('nueva') === '1' ? 'nueva' : 'detalle');
  const [form, setForm] = useState(VACIO);
  const [errores, setErrores] = useState({});
  const [aviso, setAviso] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [tipoServicioParaAgregar, setTipoServicioParaAgregar] = useState('');
  const [servicioParaAgregar, setServicioParaAgregar] = useState('');
  const [servicioProcesando, setServicioProcesando] = useState('');
  const [resultado, setResultado] = useState(null);
  const idInicial = Number(params.get('id')) || null;
  const rutCliente = params.get('cliente');

  // Si se llega desde Clientes, el cliente viene por su RUT
  useEffect(() => {
    const cliente = rutCliente && clientes.find((c) => c.rut === rutCliente);
    if (cliente) setForm((actual) => (actual.clienteId ? actual : { ...actual, clienteId: String(cliente.id) }));
  }, [clientes, rutCliente]);

  // Actualiza el detalle cuando se recarga la lista y abre la solicitud que venga en la URL
  // (por ejemplo cuando se llega desde el calendario)
  useEffect(() => {
    const id = seleccionada?.id ?? idInicial;
    if (!id) return;
    const actual = solicitudes.find((s) => s.id === id);
    if (actual && actual !== seleccionada) setSeleccionada(actual);
  }, [solicitudes, seleccionada, idInicial]);

  function limpiarParametros() {
    if (params.toString()) history.replaceState(null, '', '#/solicitudes');
  }

  function seleccionar(solicitud) {
    setSeleccionada(solicitud);
    setModo('detalle');
    setAviso(null);
    setErrores({});
    setResultado(null);
    setTipoServicioParaAgregar('');
    setServicioParaAgregar('');
  }

  function nueva() {
    setSeleccionada(null);
    setResultado(null);
    setForm(VACIO);
    setModo('nueva');
    setAviso(null);
    setErrores({});
  }

  function editar() {
    setResultado(null);
    setForm(aFormulario(seleccionada));
    setModo('editar');
    setAviso(null);
    setErrores({});
  }

  function cancelar() {
    setModo('detalle');
    setErrores({});
    limpiarParametros();
  }

  async function guardar(event) {
    event.preventDefault();
    setGuardando(true);
    setAviso(null);
    try {
      const guardada = modo === 'editar'
        ? await solicitudService.actualizar(seleccionada.id, form)
        : await solicitudService.crear(form);
      setSeleccionada(guardada);
      setModo('detalle');
      setErrores({});
      setAviso({ tipo: 'success', texto: textoGuardada(guardada) });
      limpiarParametros();
      recargar();
    } catch (e) {
      setErrores(e.data?.errores || {});
      setAviso({ tipo: 'error', texto: e.message });
    } finally {
      setGuardando(false);
    }
  }

  // Revisa si la fecha y hora chocan con algún evento confirmado
  async function revisarFecha() {
    setAviso(null);
    try {
      setResultado(await calendarioService.validarFechaSolicitud(seleccionada.id));
    } catch (e) {
      if (e.data?.conflictos) setResultado(e.data);
      else setAviso({ tipo: 'error', texto: e.message });
    }
    recargar();
  }

  // Carga la alternativa en el formulario; después hay que guardar y revisar de nuevo
  function usarAlternativa({ fecha, horaInicio, horaFin }) {
    setResultado(null);
    setForm({ ...aFormulario(seleccionada), fecha, horaInicio, horaFin });
    setModo('editar');
    setErrores({});
    setAviso({ tipo: 'warning', texto: 'Se cargó la fecha y horario alternativos. Guarda la solicitud y vuelve a revisar la disponibilidad.' });
  }

  async function agregarServicio() {
    if (!seleccionada || !servicioParaAgregar) return;
    setServicioProcesando('agregar');
    setAviso(null);
    try {
      const actualizada = await solicitudService.agregarServicio(seleccionada.id, Number(servicioParaAgregar));
      setSeleccionada(actualizada);
      setServicioParaAgregar('');
      recargar();
    } catch (e) {
      setAviso({ tipo: 'error', texto: e.message });
    } finally {
      setServicioProcesando('');
    }
  }

  async function quitarServicio(servicioId) {
    if (!seleccionada) return;
    setServicioProcesando(`quitar-${servicioId}`);
    setAviso(null);
    try {
      const actualizada = await solicitudService.quitarServicio(seleccionada.id, servicioId);
      setSeleccionada(actualizada);
      recargar();
    } catch (e) {
      setAviso({ tipo: 'error', texto: e.message });
    } finally {
      setServicioProcesando('');
    }
  }

  const campo = (nombre) => ({
    name: nombre,
    value: form[nombre],
    onChange: (e) => setForm({ ...form, [nombre]: e.target.value })
  });

  return (
    <>
      <EncabezadoPagina antetitulo="Gestión" titulo="Solicitudes de eventos" descripcion="Aquí se registran las solicitudes y se editan mientras el evento no esté confirmado. Cuando una queda registrada, al cliente le llega un correo con el resumen. Después de confirmado, los cambios se registran en Cambios.">
        {puedeEditar && <Boton onClick={nueva}><span>Nueva solicitud</span><span aria-hidden="true">+</span></Boton>}
      </EncabezadoPagina>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel>
          <div className="flex gap-2.5 border-b border-stone-200 p-3.5">
            <input type="search" placeholder="Buscar por código, cliente o tipo de evento" aria-label="Buscar solicitudes" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            <select className="w-auto" aria-label="Filtrar por estado" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value="">Todos los estados</option>
              <option value="pendiente">Pendientes de información</option>
              <option value="registrada">Registradas</option>
              <option value="confirmado">Fecha confirmada</option>
            </select>
          </div>
          {error && <Aviso tipo="error" className="m-3.5">{error}</Aviso>}
          {cargando && !solicitudes.length
            ? <Vacio>Cargando…</Vacio>
            : (!error || solicitudes.length > 0) && <DataTable columnas={columnas} datos={visibles} vacio="No hay solicitudes que coincidan con la búsqueda o el filtro." seleccionadoId={seleccionada?.id} onSeleccionar={seleccionar} />}
        </Panel>

        <Panel lateral>
          {modo === 'detalle' ? (
            <DetalleSolicitud
              solicitud={seleccionada}
              aviso={aviso}
              resultado={resultado}
              puedeEditar={puedeEditar}
              serviciosDisponibles={serviciosDisponibles}
              errorServicios={errorServicios}
              tipoServicioParaAgregar={tipoServicioParaAgregar}
              servicioParaAgregar={servicioParaAgregar}
              servicioProcesando={servicioProcesando}
              onTipoServicioParaAgregar={(tipo) => {
                setTipoServicioParaAgregar(tipo);
                setServicioParaAgregar('');
              }}
              onServicioParaAgregar={setServicioParaAgregar}
              onAgregarServicio={agregarServicio}
              onQuitarServicio={quitarServicio}
              onEditar={editar}
              onRevisarFecha={revisarFecha}
              onUsarAlternativa={usarAlternativa}
              onRegistrarCambio={() => onNavegar(`cambios?nuevo=1&evento=${seleccionada.id}`)}
              onIrACotizaciones={() => onNavegar('cotizaciones')}
            />
          ) : (
            <>
              <Antetitulo className="mb-2">{modo === 'editar' ? `Solicitud ${seleccionada.codigo}` : 'Nueva solicitud'}</Antetitulo>
              <h2 className="mb-4 text-xl font-bold">{modo === 'editar' ? 'Actualizar solicitud' : 'Registrar solicitud'}</h2>
              {aviso && <Aviso tipo={aviso.tipo}><p>{aviso.texto}</p></Aviso>}
              {!clientes.length && <Aviso tipo="warning"><p>No hay clientes registrados. Registra primero el cliente en la sección Clientes.</p></Aviso>}
              <form className="grid gap-4" onSubmit={guardar} noValidate>
                <Campo etiqueta="Cliente" error={errores.clienteId}>
                  <select {...campo('clienteId')}>
                    <option value="">Selecciona un cliente registrado</option>
                    {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.rut ? ` · ${c.rut}` : ''}</option>)}
                  </select>
                </Campo>
                <SelectorTipoEvento etiqueta="Tipo de evento" guardado={modo === 'editar' ? seleccionada : null} error={errores.tipoEvento} value={form.tipoEvento} onChange={(tipoEvento) => setForm((actual) => ({ ...actual, tipoEvento }))} />
                <Campo etiqueta="Fecha" error={errores.fecha}><input type="date" min={fechaMinima()} {...campo('fecha')} /></Campo>
                <div className="grid grid-cols-2 gap-3">
                  <Campo etiqueta="Hora de inicio" error={errores.horaInicio}><input type="time" {...campo('horaInicio')} /></Campo>
                  <Campo etiqueta="Hora de término" error={errores.horaFin}><input type="time" {...campo('horaFin')} /></Campo>
                </div>
                <Campo etiqueta="Cantidad de personas" error={errores.cantidadPersonas}><input type="number" min="1" step="1" {...campo('cantidadPersonas')} /></Campo>
                <SelectorLugar key={seleccionada?.id ?? 'nueva'} etiqueta="Lugar" error={errores.lugar} espacioId={form.espacioId} lugar={form.lugar} onChange={(valor) => setForm((actual) => ({ ...actual, ...valor }))} />
                <Campo etiqueta="Requerimientos técnicos" error={errores.requerimientosTecnicos}><textarea rows={3} maxLength={2000} {...campo('requerimientosTecnicos')} /></Campo>
                <p className="text-xs text-stone-500">El cliente es obligatorio. Los servicios adicionales se asocian después de guardar la solicitud. Si falta algún otro dato, la solicitud quedará pendiente hasta completarla.</p>
                <div className="flex gap-2.5">
                  <Boton type="submit" className="flex-1" disabled={guardando}>
                    <span>{modo === 'editar' ? 'Guardar cambios' : 'Registrar solicitud'}</span><span aria-hidden="true">→</span>
                  </Boton>
                  <Boton variante="secundario" onClick={cancelar}>Cancelar</Boton>
                </div>
              </form>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}

function DetalleSolicitud({
  solicitud,
  aviso,
  resultado,
  puedeEditar,
  serviciosDisponibles,
  errorServicios,
  tipoServicioParaAgregar,
  servicioParaAgregar,
  servicioProcesando,
  onTipoServicioParaAgregar,
  onServicioParaAgregar,
  onAgregarServicio,
  onQuitarServicio,
  onEditar,
  onRevisarFecha,
  onUsarAlternativa,
  onRegistrarCambio,
  onIrACotizaciones
}) {
  if (!solicitud) {
    return (
      <>
        <Antetitulo>Detalle</Antetitulo>
        <Vacio>Selecciona una solicitud para ver su detalle.</Vacio>
      </>
    );
  }
  const s = solicitud;
  const confirmada = s.estado === 'confirmado';
  const puedeRevisarFecha = !confirmada && s.fecha && s.horaInicio && s.horaFin;
  // Registrada y con la fecha habilitada
  const listaParaCotizar = s.estado === 'registrada' && s.fechaHabilitada;
  const servicios = s.servicios || [];
  const idsAsociados = new Set(servicios.map((servicio) => servicio.id));
  const serviciosActivos = serviciosDisponibles.filter((servicio) => servicio.tipoServicio?.activo !== false);
  const opcionesDisponibles = serviciosActivos.filter((servicio) => !idsAsociados.has(servicio.id));
  const tiposDisponibles = Array.from(
    new Map(serviciosActivos.map((servicio) => [servicio.tipoServicio.id, servicio.tipoServicio])).values()
  ).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const serviciosDelTipo = opcionesDisponibles.filter(
    (servicio) => servicio.tipoServicioId === Number(tipoServicioParaAgregar)
  );
  const servicioSeleccionado = serviciosDelTipo.find((servicio) => servicio.id === Number(servicioParaAgregar));
  return (
    <>
      <Antetitulo className="mb-2">Solicitud {s.codigo}</Antetitulo>
      <h2 className="mb-2 text-xl font-bold">{s.cliente.nombre}</h2>
      <div className="mb-4" data-estado-detalle><EstadoBadge estado={s.estado} fechaHabilitada={s.fechaHabilitada} /></div>
      {aviso && <Aviso tipo={aviso.tipo}><p>{aviso.texto}</p></Aviso>}
      {s.cerrado ? (
        <Aviso tipo="success" titulo="Evento cerrado">
          <p>Gerencia aprobó el cierre, así que ya no se puede modificar.</p>
        </Aviso>
      ) : confirmada ? (
        <Aviso tipo="success" titulo="Evento confirmado: ya no se edita">
          <p>Cualquier cambio que pida el cliente se registra en Cambios y lo aprueba Gerencia.</p>
        </Aviso>
      ) : s.faltantes.length ? (
        <Aviso tipo="warning" titulo="Solicitud pendiente: falta información obligatoria">
          <ul>{s.faltantes.map((f) => <li key={f}>{f}</li>)}</ul>
        </Aviso>
      ) : (
        <Aviso tipo="success" titulo="Solicitud registrada">
          <p>Tiene toda la información obligatoria y puede continuar con las siguientes etapas del proceso.</p>
        </Aviso>
      )}
      <ListaDatos datos={[
        ['Tipo de evento', s.tipoEvento || '—'],
        ['Incluye del inventario', s.incluye.length ? textoIncluye(s.incluye) : null],
        ['Fecha', s.fecha ? formatearFecha(s.fecha) : '—'],
        ['Horario', formatearHorario(s) || '—'],
        ['Cantidad de personas', s.cantidadPersonas ?? '—'],
        ['Lugar', s.espacio ? textoEspacio(s.espacio) : s.lugar || '—'],
        ['Requerimientos técnicos', s.requerimientosTecnicos || '—']
      ]} />
      <div className="mb-4 border-t border-stone-200 pt-4">
        <Antetitulo className="mb-2">Servicios adicionales</Antetitulo>
        {servicios.length ? (
          <ul className="mb-3 grid gap-2 text-sm">
            {servicios.map((servicio) => (
              <li key={servicio.id} className="flex items-center justify-between gap-3 rounded-md bg-stone-50 px-3 py-2">
                <div className="min-w-0">
                  <span className="block font-medium">{servicio.nombre}</span>
                  <span className="block text-xs text-stone-500">{textoPrecioServicio(servicio.versionServicio)}</span>
                </div>
                {puedeEditar && !confirmada && (
                  <Boton
                    variante="enlace"
                    disabled={Boolean(servicioProcesando)}
                    onClick={() => onQuitarServicio(servicio.id)}
                  >
                    {servicioProcesando === `quitar-${servicio.id}` ? 'Quitando…' : 'Quitar'}
                  </Boton>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="mb-3 text-sm text-stone-500">No hay servicios asociados.</p>}
        {errorServicios && <Aviso tipo="error" className="mb-3">{errorServicios}</Aviso>}
        {puedeEditar && !confirmada && (
          <div className="grid gap-2.5">
            <select
              aria-label="Tipo de servicio para agregar"
              value={tipoServicioParaAgregar}
              onChange={(event) => onTipoServicioParaAgregar(event.target.value)}
              disabled={Boolean(servicioProcesando)}
            >
              <option value="">Selecciona un tipo de servicio</option>
              {tiposDisponibles.map((tipo) => <option key={tipo.id} value={tipo.id}>{tipo.nombre}</option>)}
            </select>
            <div className="flex items-start gap-2.5">
              <div className="min-w-0 flex-1">
                <select
                  className="h-10 w-full"
                  aria-label="Servicio para agregar"
                  value={servicioParaAgregar}
                  onChange={(event) => onServicioParaAgregar(event.target.value)}
                  disabled={!tipoServicioParaAgregar || !serviciosDelTipo.length || Boolean(servicioProcesando)}
                >
                  <option value="">
                    {tipoServicioParaAgregar && !serviciosDelTipo.length
                      ? 'No hay más servicios disponibles de este tipo'
                      : 'Selecciona un servicio activo'}
                  </option>
                  {serviciosDelTipo.map((servicio) => <option key={servicio.id} value={servicio.id}>{servicio.nombre}</option>)}
                </select>
                {servicioSeleccionado && (
                  <p className="mt-1 text-xs text-stone-500">{textoPrecioServicio(servicioSeleccionado.versionActiva)}</p>
                )}
              </div>
              <Boton
                variante="secundario"
                className="h-10 shrink-0"
                disabled={!servicioParaAgregar || Boolean(servicioProcesando)}
                onClick={onAgregarServicio}
              >
                {servicioProcesando === 'agregar' ? 'Agregando…' : 'Agregar'}
              </Boton>
            </div>
          </div>
        )}
      </div>
      <ResultadoDisponibilidad
        resultado={resultado}
        consulta={puedeEditar && !confirmada ? { fecha: s.fecha, horaInicio: s.horaInicio, horaFin: s.horaFin, excluirId: s.id } : null}
        textoElegir="Usar"
        onElegir={onUsarAlternativa}
      />
      <div className="grid gap-2.5">
        {puedeEditar && !confirmada && (
          <Boton onClick={onEditar}><span>{s.faltantes.length ? 'Completar información' : 'Editar solicitud'}</span><span aria-hidden="true">→</span></Boton>
        )}
        {puedeRevisarFecha && <Boton variante="secundario" onClick={onRevisarFecha}>Revisar y habilitar la fecha</Boton>}
        {puedeEditar && !confirmada && (
          <>
            <Boton
              variante="secundario"
              className="flex items-center justify-between disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400 disabled:hover:border-stone-300"
              disabled={!listaParaCotizar}
              onClick={onIrACotizaciones}
            >
              <span>{listaParaCotizar ? 'Ir a cotizaciones' : s.faltantes.length ? 'Completa la solicitud para cotizarla' : 'Habilita la fecha para cotizarla'}</span><span aria-hidden="true">→</span>
            </Boton>
          </>
        )}
        {puedeEditar && confirmada && !s.cerrado && (
          <Boton onClick={onRegistrarCambio}><span>Registrar cambio</span><span aria-hidden="true">→</span></Boton>
        )}
        {puedeEditar && !confirmada && (
          <p className="text-xs text-stone-500">Se puede editar hasta que el evento se confirme. Después, los cambios se registran en Cambios y los aprueba Gerencia.</p>
        )}
      </div>
      {confirmada && <CambiosDelEvento key={s.id} solicitudId={s.id} />}
    </>
  );
}

// Cambios pedidos para este evento, con enlace a Cambios
function CambiosDelEvento({ solicitudId }) {
  const { datos: cambios, cargando } = useFetch(useCallback(() => cambioService.listar('', solicitudId), [solicitudId]));
  return (
    <section className="mt-5 border-t border-stone-200 pt-4" aria-label="Cambios del evento">
      <Antetitulo className="mb-2.5">Cambios del evento</Antetitulo>
      {cargando && !cambios.length ? <p className="text-xs text-stone-500">Cargando…</p> : <ListaCambios cambios={cambios} />}
    </section>
  );
}
