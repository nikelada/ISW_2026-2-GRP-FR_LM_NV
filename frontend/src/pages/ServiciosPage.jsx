import { useCallback, useEffect, useMemo, useState } from 'react';
import CambiosPrecio from '../components/CambiosPrecio.jsx';
import DataTable from '../components/DataTable.jsx';
import EncabezadoPagina from '../components/EncabezadoPagina.jsx';
import Antetitulo from '../components/ui/Antetitulo.jsx';
import Aviso from '../components/ui/Aviso.jsx';
import Badge from '../components/ui/Badge.jsx';
import Boton from '../components/ui/Boton.jsx';
import Campo from '../components/ui/Campo.jsx';
import ListaDatos from '../components/ui/ListaDatos.jsx';
import Panel from '../components/ui/Panel.jsx';
import Vacio from '../components/ui/Vacio.jsx';
import { useFetch } from '../hooks/useFetch.js';
import * as inventarioService from '../services/inventarioService.js';
import * as servicioService from '../services/servicioService.js';
import * as tipoServicioService from '../services/tipoServicioService.js';
import { esGerencia, esProduccion } from '../utils/roles.js';

const TIPO_VACIO = { nombre: '', descripcion: '' };
const SERVICIO_VACIO = {
  tipoServicioId: '',
  nombre: '',
  descripcion: '',
  precio: '',
  tipoPrecio: 'fijo',
  // Objetos del inventario incluidos, como filas del formulario (texto)
  items: []
};
// preciosExtra: { [inventarioId]: { precio, tipoPrecio } } de los objetos que incluye el servicio
const CAMBIO_PRECIO_VACIO = { precio: '', tipoPrecio: 'fijo', preciosExtra: {} };
// El precio extra solo se llena al registrar el servicio; después se cambia con Editar precio
const FILA_VACIA = { inventarioId: '', cantidad: '', precioExtra: '', tipoPrecioExtra: 'fijo' };
// Los reutilizables se devuelven después del evento; los demás se gastan en cada evento
const usoObjeto = (objeto) => (objeto.reutilizable ? 'Reutilizable' : 'Se consume');
// Los objetos eliminados del inventario siguen en la versión (con su nombre), pero no se editan
const vigentes = (objetos) => objetos.filter((objeto) => !objeto.eliminado);
// "Extra: $5.000 por hora": precio de cada unidad extra que se puede agregar al cotizar
const textoPrecioExtra = (precioExtra) => (precioExtra
  ? `Extra: ${formatoPrecio.format(precioExtra.precio)} ${precioExtra.tipoPrecio === 'por_hora' ? 'por hora' : 'fijo'}`
  : 'Sin precio extra');

const formatoPrecio = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0
});

const LABEL_TIPO_PRECIO = {
  fijo: 'Precio fijo',
  por_hora: 'Por hora'
};

const labelTipoPrecio = (tipoPrecio) => LABEL_TIPO_PRECIO[tipoPrecio] || tipoPrecio || '—';

const columnasServicios = [
  {
    campo: 'nombre',
    titulo: 'Servicio',
    render: (s) => (
      <>
        <strong className="mr-2">{s.nombre}</strong>
        {!s.activo && <Badge color="rojo">Inactivo</Badge>}
      </>
    )
  },
  { campo: 'tipoServicio', titulo: 'Tipo', render: (s) => s.tipoServicio.nombre },
  {
    campo: 'precio',
    titulo: 'Precio',
    className: 'whitespace-nowrap',
    render: (s) => (s.versionActiva ? formatoPrecio.format(s.versionActiva.precio) : 'Sin versión activa')
  },
  {
    campo: 'tipoPrecio',
    titulo: 'Cobro',
    render: (s) => labelTipoPrecio(s.versionActiva?.tipoPrecio)
  }
];

const columnasTipos = [
  { campo: 'nombre', titulo: 'Tipo de servicio', render: (tipo) => <strong>{tipo.nombre}</strong> },
  { campo: 'descripcion', titulo: 'Descripción', render: (tipo) => tipo.descripcion || '—' },
  { campo: 'cantidadServicios', titulo: 'Servicios' }
];

export default function ServiciosPage({ user }) {
  const puedeEditar = esProduccion(user);
  const puedeRevisarCambios = esGerencia(user);
  const [vista, setVista] = useState('servicios');
  const [tipoServicioId, setTipoServicioId] = useState('');
  const [seleccionado, setSeleccionado] = useState(null);
  const [creandoServicio, setCreandoServicio] = useState(false);
  const [editandoServicio, setEditandoServicio] = useState(false);
  const [cambiandoPrecio, setCambiandoPrecio] = useState(false);
  const [formServicio, setFormServicio] = useState(SERVICIO_VACIO);
  const [formCambioPrecio, setFormCambioPrecio] = useState(CAMBIO_PRECIO_VACIO);
  const [erroresServicio, setErroresServicio] = useState({});
  const [erroresCambioPrecio, setErroresCambioPrecio] = useState({});
  const [avisoServicio, setAvisoServicio] = useState(null);
  const [guardandoServicio, setGuardandoServicio] = useState(false);
  const [guardandoCambioPrecio, setGuardandoCambioPrecio] = useState(false);
  const [mostrarInactivos, setMostrarInactivos] = useState(false);
  const [cambiandoEstado, setCambiandoEstado] = useState(false);
  const [creandoTipo, setCreandoTipo] = useState(false);
  const [formTipo, setFormTipo] = useState(TIPO_VACIO);
  const [erroresTipo, setErroresTipo] = useState({});
  const [avisoTipo, setAvisoTipo] = useState(null);
  const [guardandoTipo, setGuardandoTipo] = useState(false);
  const {
    datos: tipos,
    cargando: cargandoTipos,
    error: errorTipos,
    recargar: recargarTipos
  } = useFetch(useCallback(() => tipoServicioService.listar(), []));
  const {
    datos: servicios,
    cargando,
    error: errorServicios,
    recargar: recargarServicios
  } = useFetch(useCallback(() => servicioService.listar({ incluirInactivos: mostrarInactivos }), [mostrarInactivos]));
  // Solo quien edita necesita la lista del inventario para elegir objetos
  const { datos: inventario } = useFetch(useCallback(() => (puedeEditar ? inventarioService.listar() : Promise.resolve([])), [puedeEditar]));

  const serviciosFiltrados = useMemo(
    () => (tipoServicioId
      ? servicios.filter((servicio) => servicio.tipoServicioId === Number(tipoServicioId))
      : servicios),
    [servicios, tipoServicioId]
  );
  const tiposConCantidad = useMemo(
    () => tipos.map((tipo) => ({
      ...tipo,
      // Solo los activos, para que no cambie al marcar Mostrar inactivos
      cantidadServicios: servicios.filter((servicio) => servicio.activo && servicio.tipoServicioId === tipo.id).length
    })),
    [tipos, servicios]
  );

  useEffect(() => {
    setSeleccionado((actual) => {
      if (!actual) return actual;
      return serviciosFiltrados.find((servicio) => servicio.id === actual.id) || null;
    });
  }, [serviciosFiltrados]);

  function mostrarVista(nuevaVista) {
    setVista(nuevaVista);
    setCreandoServicio(false);
    setEditandoServicio(false);
    setCambiandoPrecio(false);
    setCreandoTipo(false);
    setErroresServicio({});
    setErroresCambioPrecio({});
    setErroresTipo({});
    setAvisoServicio(null);
    setAvisoTipo(null);
  }

  function nuevoServicio() {
    setFormServicio(SERVICIO_VACIO);
    setErroresServicio({});
    setAvisoServicio(null);
    setCreandoServicio(true);
    setEditandoServicio(false);
    setCambiandoPrecio(false);
  }

  function seleccionarServicio(servicio) {
    setSeleccionado(servicio);
    setCreandoServicio(false);
    setEditandoServicio(false);
    setCambiandoPrecio(false);
    setErroresServicio({});
    setErroresCambioPrecio({});
    setAvisoServicio(null);
  }

  function cancelarServicio() {
    setCreandoServicio(false);
    setEditandoServicio(false);
    setCambiandoPrecio(false);
    setErroresServicio({});
    setErroresCambioPrecio({});
  }

  function editarServicio() {
    setFormServicio({
      ...SERVICIO_VACIO,
      tipoServicioId: String(seleccionado.tipoServicioId),
      nombre: seleccionado.nombre,
      descripcion: seleccionado.descripcion || '',
      items: vigentes(seleccionado.incluye).map(({ inventarioId, cantidad }) => ({ ...FILA_VACIA, inventarioId: String(inventarioId), cantidad: String(cantidad) }))
    });
    setErroresServicio({});
    setAvisoServicio(null);
    setCreandoServicio(false);
    setEditandoServicio(true);
    setCambiandoPrecio(false);
  }

  function editarPrecio() {
    setFormCambioPrecio({
      precio: String(seleccionado.versionActiva.precio),
      tipoPrecio: seleccionado.versionActiva.tipoPrecio,
      preciosExtra: Object.fromEntries(vigentes(seleccionado.incluye).map(({ inventarioId, precioExtra }) => [
        inventarioId,
        { precio: precioExtra ? String(precioExtra.precio) : '', tipoPrecio: precioExtra?.tipoPrecio || 'fijo' }
      ]))
    });
    setErroresCambioPrecio({});
    setAvisoServicio(null);
    setCreandoServicio(false);
    setEditandoServicio(false);
    setCambiandoPrecio(true);
  }

  function cancelarCambioPrecio() {
    setCambiandoPrecio(false);
    setErroresCambioPrecio({});
  }

  async function guardarCambioPrecio(event) {
    event.preventDefault();
    setGuardandoCambioPrecio(true);
    setAvisoServicio(null);
    // Solo se envían los precios extra que se llenaron y que cambian respecto de los vigentes
    const preciosExtra = vigentes(seleccionado.incluye)
      .map(({ inventarioId, precioExtra: actual }) => ({ inventarioId, actual, ...formCambioPrecio.preciosExtra[inventarioId] }))
      .filter(({ precio, tipoPrecio, actual }) => precio !== '' && (!actual || Number(precio) !== actual.precio || tipoPrecio !== actual.tipoPrecio))
      .map(({ inventarioId, precio, tipoPrecio }) => ({ inventarioId, precio, tipoPrecio }));
    try {
      await servicioService.solicitarCambio(seleccionado.id, {
        precio: formCambioPrecio.precio,
        tipoPrecio: formCambioPrecio.tipoPrecio,
        ...(preciosExtra.length ? { preciosExtra } : {})
      });
      setCambiandoPrecio(false);
      setErroresCambioPrecio({});
      setAvisoServicio({
        tipo: 'success',
        texto: `El cambio de precio de «${seleccionado.nombre}» fue enviado a Gerencia.`
      });
    } catch (error) {
      setErroresCambioPrecio(error.data?.errores || {});
      setAvisoServicio({ tipo: 'error', texto: error.message });
    } finally {
      setGuardandoCambioPrecio(false);
    }
  }

  async function guardarServicio(event) {
    event.preventDefault();
    setGuardandoServicio(true);
    setAvisoServicio(null);
    // Las filas de objetos que quedaron en blanco no se envían. Al registrar, cada objeto puede llevar su
    // precio extra; al editar no, porque los precios cambian con Editar precio (aprobación de Gerencia)
    const items = formServicio.items
      .filter((fila) => fila.inventarioId || fila.cantidad)
      .map(({ inventarioId, cantidad, precioExtra, tipoPrecioExtra }) => ({
        inventarioId,
        cantidad,
        ...(!editandoServicio && precioExtra !== '' ? { precioExtra: { precio: precioExtra, tipoPrecio: tipoPrecioExtra } } : {})
      }));
    try {
      const guardado = editandoServicio
        ? await servicioService.actualizar(seleccionado.id, {
          tipoServicioId: formServicio.tipoServicioId,
          nombre: formServicio.nombre,
          descripcion: formServicio.descripcion,
          items
        })
        : await servicioService.crear({ ...formServicio, items });
      setSeleccionado(guardado);
      setCreandoServicio(false);
      setEditandoServicio(false);
      setFormServicio(SERVICIO_VACIO);
      setErroresServicio({});
      setAvisoServicio({
        tipo: 'success',
        texto: editandoServicio
          ? `Servicio «${guardado.nombre}» actualizado.`
          : `Servicio «${guardado.nombre}» registrado.`
      });
      recargarServicios();
    } catch (error) {
      setErroresServicio(error.data?.errores || {});
      setAvisoServicio({ tipo: 'error', texto: error.message });
    } finally {
      setGuardandoServicio(false);
    }
  }

  async function cambiarEstado() {
    const { activo, nombre } = seleccionado;
    if (activo && !window.confirm(`¿Desactivar «${nombre}»? No se podrá agregar a solicitudes ni usar en cotizaciones nuevas.`)) return;
    setCambiandoEstado(true);
    setAvisoServicio(null);
    try {
      const actualizado = activo
        ? await servicioService.desactivar(seleccionado.id)
        : await servicioService.activar(seleccionado.id);
      setSeleccionado(actualizado);
      setAvisoServicio({
        tipo: 'success',
        texto: actualizado.activo
          ? `Servicio «${nombre}» reactivado.`
          : `Servicio «${nombre}» desactivado.${mostrarInactivos ? '' : ' Para volver a verlo, marca «Mostrar inactivos».'}`
      });
      recargarServicios();
    } catch (error) {
      setAvisoServicio({ tipo: 'error', texto: error.message });
    } finally {
      setCambiandoEstado(false);
    }
  }

  function nuevoTipo() {
    setFormTipo(TIPO_VACIO);
    setErroresTipo({});
    setAvisoTipo(null);
    setCreandoTipo(true);
  }

  function cancelarTipo() {
    setCreandoTipo(false);
    setErroresTipo({});
  }

  async function guardarTipo(event) {
    event.preventDefault();
    setGuardandoTipo(true);
    setAvisoTipo(null);
    try {
      const creado = await tipoServicioService.crear(formTipo);
      setAvisoTipo({ tipo: 'success', texto: `Tipo de servicio «${creado.nombre}» registrado.` });
      setCreandoTipo(false);
      setFormTipo(TIPO_VACIO);
      setErroresTipo({});
      recargarTipos();
    } catch (error) {
      setErroresTipo(error.data?.errores || {});
      setAvisoTipo({ tipo: 'error', texto: error.message });
    } finally {
      setGuardandoTipo(false);
    }
  }

  return (
    <>
      <EncabezadoPagina
        antetitulo="Gestión"
        titulo={vista === 'servicios'
          ? 'Servicios'
          : vista === 'tipos' ? 'Tipos de servicio' : 'Cambios de precio'}
        descripcion={vista === 'servicios'
          ? 'Servicios disponibles y su precio actual.'
          : vista === 'tipos'
            ? 'Tipos utilizados para organizar los servicios disponibles.'
            : 'Solicitudes pendientes de aprobación para precios y modalidades de cobro.'}
      >
        <div className="flex gap-2.5">
          {vista === 'servicios' && puedeEditar && <Boton onClick={nuevoServicio}>Nuevo servicio</Boton>}
          {vista === 'tipos' && puedeEditar && <Boton onClick={nuevoTipo}>Nuevo tipo de servicio</Boton>}
          {vista !== 'servicios' && <Boton variante="secundario" onClick={() => mostrarVista('servicios')}>Ver servicios</Boton>}
          {puedeRevisarCambios && vista === 'servicios' && (
            <Boton variante="secundario" onClick={() => mostrarVista('cambios')}>Cambios de precio</Boton>
          )}
          {vista !== 'tipos' && <Boton variante="secundario" onClick={() => mostrarVista('tipos')}>Tipos de servicio</Boton>}
        </div>
      </EncabezadoPagina>

      {vista === 'tipos' ? (
        <div className={`grid grid-cols-1 items-start gap-4 ${creandoTipo ? 'lg:grid-cols-[minmax(0,1fr)_380px]' : ''}`}>
          <Panel>
            {errorTipos && <Aviso tipo="error" className="m-3.5">{errorTipos}</Aviso>}
            {avisoTipo && !creandoTipo && <Aviso tipo={avisoTipo.tipo} className="m-3.5">{avisoTipo.texto}</Aviso>}
            {cargandoTipos && !tipos.length
              ? <Vacio>Cargando…</Vacio>
              : (
                <DataTable
                  columnas={columnasTipos}
                  datos={tiposConCantidad}
                  vacio="No hay tipos de servicio registrados."
                />
              )}
          </Panel>

          {creandoTipo && (
            <Panel lateral>
              <Antetitulo className="mb-2">Nuevo tipo</Antetitulo>
              <h2 className="mb-4 text-xl font-bold">Registrar tipo de servicio</h2>
              {avisoTipo && <Aviso tipo={avisoTipo.tipo}>{avisoTipo.texto}</Aviso>}
              <form className="grid gap-4" onSubmit={guardarTipo} noValidate>
                <Campo etiqueta="Nombre" error={erroresTipo.nombre}>
                  <input
                    type="text"
                    maxLength={100}
                    value={formTipo.nombre}
                    onChange={(event) => setFormTipo({ ...formTipo, nombre: event.target.value })}
                  />
                </Campo>
                <Campo etiqueta="Descripción" error={erroresTipo.descripcion}>
                  <textarea
                    maxLength={1000}
                    value={formTipo.descripcion}
                    onChange={(event) => setFormTipo({ ...formTipo, descripcion: event.target.value })}
                  />
                </Campo>
                <p className="text-xs text-stone-500">El nombre es obligatorio.</p>
                <div className="flex gap-2.5">
                  <Boton type="submit" className="flex-1" disabled={guardandoTipo}>
                    <span>{guardandoTipo ? 'Guardando…' : 'Registrar tipo'}</span><span aria-hidden="true">→</span>
                  </Boton>
                  <Boton variante="secundario" onClick={cancelarTipo}>Cancelar</Boton>
                </div>
              </form>
            </Panel>
          )}
        </div>
      ) : vista === 'cambios' ? (
        <CambiosPrecio user={user} />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Panel>
          <div className="flex gap-2.5 border-b border-stone-200 p-3.5">
            <select
              className="w-auto"
              aria-label="Filtrar por tipo de servicio"
              value={tipoServicioId}
              onChange={(event) => setTipoServicioId(event.target.value)}
            >
              <option value="">Todos los tipos</option>
              {tipos.map((tipo) => <option key={tipo.id} value={tipo.id}>{tipo.nombre}</option>)}
            </select>
            {puedeEditar && (
              <label className="flex items-center gap-2 text-sm text-stone-800">
                <input
                  type="checkbox"
                  checked={mostrarInactivos}
                  onChange={(event) => setMostrarInactivos(event.target.checked)}
                />
                Mostrar inactivos
              </label>
            )}
          </div>
          {(errorTipos || errorServicios) && (
            <Aviso tipo="error" className="m-3.5">{errorTipos || errorServicios}</Aviso>
          )}
          {avisoServicio && !creandoServicio && !editandoServicio && !cambiandoPrecio && (
            <Aviso tipo={avisoServicio.tipo} className="m-3.5">{avisoServicio.texto}</Aviso>
          )}
          {cargando && !servicios.length
            ? <Vacio>Cargando…</Vacio>
            : (
              <DataTable
                columnas={columnasServicios}
                datos={serviciosFiltrados}
                vacio="No hay servicios disponibles con este filtro."
                seleccionadoId={seleccionado?.id}
                onSeleccionar={seleccionarServicio}
              />
            )}
          </Panel>

          <Panel lateral>
            {creandoServicio || editandoServicio ? (
              <FormularioServicio
                tipos={tipos}
                inventario={inventario}
                preciosExtra={editandoServicio ? new Map(seleccionado.incluye.map((o) => [String(o.inventarioId), o.precioExtra])) : null}
                form={formServicio}
                setForm={setFormServicio}
                errores={erroresServicio}
                aviso={avisoServicio}
                guardando={guardandoServicio}
                onGuardar={guardarServicio}
                onCancelar={cancelarServicio}
                editando={editandoServicio}
              />
            ) : cambiandoPrecio ? (
              <FormularioCambioPrecio
                objetos={vigentes(seleccionado.incluye)}
                form={formCambioPrecio}
                setForm={setFormCambioPrecio}
                errores={erroresCambioPrecio}
                aviso={avisoServicio}
                guardando={guardandoCambioPrecio}
                onGuardar={guardarCambioPrecio}
                onCancelar={cancelarCambioPrecio}
              />
            ) : (
              <DetalleServicio
                servicio={seleccionado}
                puedeEditar={puedeEditar}
                onEditar={editarServicio}
                onEditarPrecio={editarPrecio}
                onCambiarEstado={cambiarEstado}
                cambiandoEstado={cambiandoEstado}
              />
            )}
          </Panel>
        </div>
      )}
    </>
  );
}

function FormularioServicio({ tipos, inventario, preciosExtra, form, setForm, errores, aviso, guardando, onGuardar, onCancelar, editando }) {
  const campo = (nombre) => ({
    name: nombre,
    value: form[nombre],
    onChange: (event) => setForm({ ...form, [nombre]: event.target.value })
  });

  return (
    <>
      <Antetitulo className="mb-2">{editando ? 'Modificar servicio' : 'Nuevo servicio'}</Antetitulo>
      <h2 className="mb-4 text-xl font-bold">{editando ? form.nombre : 'Registrar servicio'}</h2>
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {!tipos.length && (
        <Aviso tipo="warning">Registra primero un tipo de servicio.</Aviso>
      )}
      <form className="grid gap-4" onSubmit={onGuardar} noValidate>
        <Campo etiqueta="Tipo de servicio" error={errores.tipoServicioId}>
          <select {...campo('tipoServicioId')}>
            <option value="">Selecciona un tipo</option>
            {tipos.map((tipo) => <option key={tipo.id} value={tipo.id}>{tipo.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <input type="text" maxLength={150} {...campo('nombre')} />
        </Campo>
        <Campo etiqueta="Descripción" error={errores.descripcion}>
          <textarea maxLength={1000} {...campo('descripcion')} />
        </Campo>
        {!editando && (
          <>
            <Campo etiqueta="Precio" error={errores.precio}>
              <InputPrecio
                value={form.precio}
                onChange={(precio) => setForm({ ...form, precio })}
              />
            </Campo>
            <Campo etiqueta="Cobro" error={errores.tipoPrecio}>
              <select {...campo('tipoPrecio')}>
                <option value="fijo">Precio fijo</option>
                <option value="por_hora">Por hora</option>
              </select>
            </Campo>
          </>
        )}
        <ObjetosIncluidos
          filas={form.items}
          cambiarFilas={(cambio) => setForm((actual) => ({ ...actual, items: cambio(actual.items) }))}
          inventario={inventario}
          preciosExtra={preciosExtra}
          error={errores.items}
        />
        <p className="text-xs text-stone-500">Todos los campos son obligatorios, salvo los objetos del inventario.</p>
        <div className="flex gap-2.5">
          <Boton type="submit" className="flex-1" disabled={guardando || !tipos.length}>
            <span>{guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Registrar servicio'}</span><span aria-hidden="true">→</span>
          </Boton>
          <Boton variante="secundario" onClick={onCancelar}>Cancelar</Boton>
        </div>
      </form>
    </>
  );
}

function FormularioCambioPrecio({ objetos, form, setForm, errores, aviso, guardando, onGuardar, onCancelar }) {
  const cambiarExtra = (inventarioId, datos) => setForm({
    ...form,
    preciosExtra: { ...form.preciosExtra, [inventarioId]: { ...form.preciosExtra[inventarioId], ...datos } }
  });

  return (
    <>
      <Antetitulo className="mb-2">Cambio sujeto a aprobación</Antetitulo>
      <h2 className="mb-4 text-xl font-bold">Editar precio</h2>
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      <form className="grid gap-4" onSubmit={onGuardar} noValidate>
        <Campo etiqueta="Precio" error={errores.precio}>
          <InputPrecio
            value={form.precio}
            onChange={(precio) => setForm({ ...form, precio })}
          />
        </Campo>
        <Campo etiqueta="Cobro" error={errores.tipoPrecio}>
          <select
            name="tipoPrecio"
            value={form.tipoPrecio}
            onChange={(event) => setForm({ ...form, tipoPrecio: event.target.value })}
          >
            <option value="fijo">Precio fijo</option>
            <option value="por_hora">Por hora</option>
          </select>
        </Campo>
        {objetos.length > 0 && (
          <fieldset className="grid gap-2.5">
            <legend className="mb-1 text-xs font-semibold text-stone-600">Precios extra</legend>
            <p className="text-xs text-stone-500">Precio de cada unidad extra que se puede agregar al cotizar. Un objeto sin precio extra no se ofrece como extra.</p>
            {objetos.map((objeto) => {
              const valor = form.preciosExtra[objeto.inventarioId];
              return (
                <div key={objeto.inventarioId} className="grid gap-1">
                  <span className="text-sm">{objeto.nombre}</span>
                  <div className="flex items-center gap-2">
                    <InputPrecio aria-label={`Precio extra de ${objeto.nombre}`} value={valor.precio} onChange={(precio) => cambiarExtra(objeto.inventarioId, { precio })} />
                    <select aria-label={`Cobro del extra de ${objeto.nombre}`} className="w-28 shrink-0" value={valor.tipoPrecio} onChange={(event) => cambiarExtra(objeto.inventarioId, { tipoPrecio: event.target.value })}>
                      <option value="fijo">Fijo</option>
                      <option value="por_hora">Por hora</option>
                    </select>
                  </div>
                </div>
              );
            })}
            {errores.preciosExtra && <span className="text-xs font-medium text-red-700" data-campo-error>{errores.preciosExtra}</span>}
          </fieldset>
        )}
        <p className="text-xs text-stone-500">El cambio se aplicará solamente si Gerencia lo aprueba.</p>
        <div className="flex gap-2.5">
          <Boton type="submit" className="flex-1" disabled={guardando}>
            <span>{guardando ? 'Enviando…' : 'Enviar a Gerencia'}</span><span aria-hidden="true">→</span>
          </Boton>
          <Boton variante="secundario" onClick={onCancelar}>Cancelar</Boton>
        </div>
      </form>
    </>
  );
}

function InputPrecio({ value, onChange, ...props }) {
  return (
    <input
      {...props}
      type="number"
      min="1"
      max="10000000"
      step="1"
      className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      name="precio"
      value={value}
      onKeyDown={(event) => {
        if (['-', '+', 'e', 'E', '.', ','].includes(event.key)) event.preventDefault();
      }}
      onChange={(event) => {
        if (/^\d*$/.test(event.target.value)) onChange(event.target.value);
      }}
    />
  );
}

function DetalleServicio({ servicio, puedeEditar, onEditar, onEditarPrecio, onCambiarEstado, cambiandoEstado }) {
  if (!servicio) {
    return (
      <>
        <Antetitulo>Detalle</Antetitulo>
        <Vacio>Selecciona un servicio para ver su información.</Vacio>
      </>
    );
  }

  const version = servicio.versionActiva;
  return (
    <>
      <Antetitulo className="mb-2">{servicio.tipoServicio.nombre}</Antetitulo>
      <h2 className="mb-2 text-xl font-bold">{servicio.nombre}</h2>
      {!servicio.activo && (
        <Aviso tipo="warning">Servicio inactivo: no se puede agregar a solicitudes ni usar en cotizaciones nuevas.</Aviso>
      )}
      <ListaDatos datos={[
        ['Descripción', servicio.descripcion || '—'],
        ['Precio', version ? formatoPrecio.format(version.precio) : '—'],
        ['Cobro', labelTipoPrecio(version?.tipoPrecio)]
      ]} />
      {!version && <Aviso tipo="warning">Este servicio no tiene una versión de precio activa.</Aviso>}
      <section className="mb-4" aria-label="Incluye del inventario">
        <Antetitulo className="mb-1.5">Incluye del inventario</Antetitulo>
        {servicio.incluye.length ? (
          <ul className="grid gap-1 text-sm">
            {servicio.incluye.map((objeto) => (
              <li key={objeto.inventarioId ?? `eliminado-${objeto.nombre}`} className="grid">
                <div className="flex justify-between gap-3">
                  <span>
                    {objeto.nombre}
                    <span className={`ml-1.5 text-xs ${objeto.eliminado ? 'text-amber-700' : 'text-stone-500'}`}>· {objeto.eliminado ? 'Eliminado del inventario' : usoObjeto(objeto)}</span>
                  </span>
                  <span className="shrink-0 text-stone-500">{objeto.cantidad ? `× ${objeto.cantidad}` : 'Solo como extra'}</span>
                </div>
                {objeto.precioExtra && <span className="text-xs text-stone-500">{textoPrecioExtra(objeto.precioExtra)}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">No incluye objetos del inventario.</p>
        )}
      </section>
      {puedeEditar && servicio.activo && (
        <>
          <div className="flex gap-2.5">
            <Boton className="flex-1" onClick={onEditar}><span className="block w-full text-center">Editar servicio</span></Boton>
            <Boton className="flex-1" variante="secundario" onClick={onEditarPrecio}><span className="block w-full text-center">Editar precio</span></Boton>
          </div>
          <Boton variante="enlace" className="mt-3" onClick={onCambiarEstado} disabled={cambiandoEstado}>
            {cambiandoEstado ? 'Desactivando…' : 'Desactivar servicio'}
          </Boton>
        </>
      )}
      {puedeEditar && !servicio.activo && (
        <Boton className="w-full" onClick={onCambiarEstado} disabled={cambiandoEstado}>
          <span className="block w-full text-center">{cambiandoEstado ? 'Reactivando…' : 'Reactivar servicio'}</span>
        </Boton>
      )}
    </>
  );
}

// Objetos del inventario que incluye el servicio, igual que en Tipos de evento.
// Se guardan junto con el resto del formulario
// Con preciosExtra (al editar) se muestra el precio extra vigente de cada objeto; sin él (al registrar),
// cada objeto tiene campos para su precio extra
function ObjetosIncluidos({ filas, cambiarFilas, inventario, preciosExtra, error }) {
  const categorias = [...new Set(inventario.map((objeto) => objeto.categoria))];
  const elegidos = new Set(filas.map((fila) => fila.inventarioId));
  const cambiar = (indice, datos) => cambiarFilas((actuales) => actuales.map((fila, i) => (i === indice ? { ...fila, ...datos } : fila)));

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-xs font-semibold text-stone-600">Incluye del inventario</legend>
      <p className="text-xs text-stone-500">Con cantidad 0 el objeto no viene incluido, pero se puede agregar como extra al cotizar.</p>
      {preciosExtra && (
        <p className="text-xs text-stone-500">Si cambias lo que incluye se crea una versión nueva del servicio; las cotizaciones ya hechas conservan lo que incluían.</p>
      )}
      {filas.length ? (
        <ul className="grid gap-2" aria-label="Objetos incluidos">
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
                  <input type="number" aria-label="Cantidad" className="w-20 shrink-0" min="0" max={objeto?.stock} step="1" placeholder="Cant." value={fila.cantidad} onChange={(e) => cambiar(indice, { cantidad: e.target.value })} />
                  <Boton variante="enlace" className="shrink-0" onClick={() => cambiarFilas((actuales) => actuales.filter((_, i) => i !== indice))}>Quitar</Boton>
                </div>
                {preciosExtra ? (
                  objeto && (
                    <span className="text-xs text-stone-500">
                      {preciosExtra.get(fila.inventarioId) ? textoPrecioExtra(preciosExtra.get(fila.inventarioId)) : 'Sin precio extra: se pide con Editar precio'}
                    </span>
                  )
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 text-xs text-stone-600">Precio extra</span>
                    <InputPrecio aria-label="Precio extra (opcional)" placeholder="Opcional" value={fila.precioExtra} onChange={(precioExtra) => cambiar(indice, { precioExtra })} />
                    <select aria-label="Cobro del extra" className="w-28 shrink-0" value={fila.tipoPrecioExtra} onChange={(e) => cambiar(indice, { tipoPrecioExtra: e.target.value })}>
                      <option value="fijo">Fijo</option>
                      <option value="por_hora">Por hora</option>
                    </select>
                  </div>
                )}
                {objeto && <span className="text-xs text-stone-500">En stock: {objeto.stock} · {usoObjeto(objeto)}</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-md bg-stone-50 px-3 py-2 text-sm text-stone-500">No incluye objetos del inventario.</p>
      )}
      <Boton variante="enlace" className="justify-self-start" onClick={() => cambiarFilas((actuales) => [...actuales, FILA_VACIA])}>+ Agregar objeto</Boton>
      {error && <span className="text-xs font-medium text-red-700" data-campo-error>{error}</span>}
    </fieldset>
  );
}
