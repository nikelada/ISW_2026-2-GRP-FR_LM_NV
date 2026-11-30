import { useCallback, useState } from 'react';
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
import * as abonoClienteService from '../services/abonoClienteService.js';
import { formatearFecha, formatearHorario } from '../utils/fechas.js';

const formatoPrecio = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0
});

// AAAA-MM-DD (como lo manda el backend) a dd-mm-aaaa
const fechaDDMMAAAA = (fecha) => fecha.split('-').reverse().join('-');
const fechaHora = (valor) => new Date(valor).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' });

// Hoy como AAAA-MM-DD (fecha local), para proponerla en el campo y como máximo
function hoy() {
  const ahora = new Date();
  return `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
}

// Fecha local (AAAA-MM-DD) de un instante
const fechaLocal = (valor) => {
  const f = new Date(valor);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};

// Día en que se confirmó el evento, deducido de lo guardado (sin migración): el más tardío entre la firma del
// contrato y el registro del abono con el que lo pagado llegó al 50%. null si no se puede saber (p. ej. datos
// de prueba confirmados sin firma ni abonos)
function fechaConfirmacion(c) {
  const mitad = Math.ceil(c.abonoMinimo);
  let pagado = 0;
  const alCincuenta = [...c.abonos].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt) || a.id - b.id)
    .find((abono) => (pagado += abono.monto) >= mitad);
  if (!alCincuenta || !c.contratoFirmadoEn) return null;
  const firma = c.contratoFirmadoEn.slice(0, 10);
  const abono = fechaLocal(alCincuenta.createdAt);
  return firma > abono ? firma : abono;
}

// Estado actual de la cotización aceptada en el proceso de pago (RF-08 y RF-09), calculado con lo que ya se
// guarda: contrato enviado o firmado, evento confirmado, lo pagado y la fecha límite del pago final.
// Pasada la fecha límite: "atrasado" solo si el evento ya estaba confirmado en esa fecha; si se confirmó
// después (con menos de dos semanas de anticipación), el pago final queda "pendiente"
function estadoAbonos(c) {
  if (c.saldoPendiente <= 0) return { texto: 'Pagado', color: 'verde' };
  if (c.solicitud.estado === 'confirmado') {
    if (!c.fechaPagoFinal || hoy() <= c.fechaPagoFinal) return { texto: 'Confirmado · falta pago final', color: 'azul' };
    const confirmado = fechaConfirmacion(c);
    return confirmado && confirmado <= c.fechaPagoFinal
      ? { texto: 'Pago final atrasado', color: 'rojo' }
      : { texto: 'Pago final pendiente', color: 'amarillo' };
  }
  if (c.contratoFirmadoEn) return { texto: 'Contrato firmado · falta 50%', color: 'amarillo' };
  if (c.contratoEnviadoEn) return { texto: 'Contrato enviado', color: 'azul' };
  return { texto: 'Falta enviar contrato', color: 'amarillo' };
}

function EstadoAbonos({ cotizacion }) {
  const { texto, color } = estadoAbonos(cotizacion);
  return <Badge color={color}>{texto}</Badge>;
}

const columnas = [
  { campo: 'id', titulo: 'N°', className: 'text-stone-500', render: (c) => `#${c.id}` },
  {
    campo: 'cliente',
    titulo: 'Cliente / evento',
    render: (c) => (
      <>
        <strong>{c.solicitud.cliente}</strong>
        <small className="block text-stone-500">{c.solicitud.tipoEvento || 'Sin tipo de evento'}</small>
      </>
    )
  },
  {
    campo: 'fecha',
    titulo: 'Fecha del evento',
    className: 'whitespace-nowrap',
    render: (c) => (c.solicitud.fecha ? formatearFecha(c.solicitud.fecha) : '—')
  },
  { campo: 'total', titulo: 'Total', className: 'whitespace-nowrap', render: (c) => formatoPrecio.format(c.total) },
  { campo: 'estado', titulo: 'Estado', render: (c) => <EstadoAbonos cotizacion={c} /> }
];

// Cotizaciones aceptadas por el cliente y sus abonos (RF-08)
export default function AbonosPage() {
  const [busqueda, setBusqueda] = useState('');
  const [seleccionadaId, setSeleccionadaId] = useState(null);
  const [aviso, setAviso] = useState(null);
  const { datos: cotizaciones, cargando, error, recargar } = useFetch(
    useCallback(() => abonoClienteService.listar(), [])
  );
  const seleccionada = cotizaciones.find((c) => c.id === seleccionadaId) || null;
  const texto = busqueda.trim().toLowerCase();
  const visibles = texto
    ? cotizaciones.filter((c) => `${c.solicitud.cliente} ${c.solicitud.tipoEvento || ''}`.toLowerCase().includes(texto))
    : cotizaciones;

  function seleccionar(c) {
    setSeleccionadaId(c.id);
    setAviso(null);
  }

  function alRegistrar(actualizada, monto) {
    setAviso(`Abono de ${formatoPrecio.format(monto)} registrado.${actualizada.eventoConfirmado ? ' Con el 50% pagado, el evento quedó confirmado.' : ''}`);
    recargar();
  }

  function alFirmar(actualizada) {
    setAviso(`Contrato firmado registrado.${actualizada.eventoConfirmado ? ' Con el 50% pagado, el evento quedó confirmado.' : ' Ya puedes registrar los abonos.'}`);
    recargar();
  }

  return (
    <>
      <EncabezadoPagina
        antetitulo="Producción y Comercial"
        titulo="Abonos"
        descripcion="Cotizaciones aceptadas por el cliente y sus abonos."
      />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Panel>
          <div className="flex gap-2.5 border-b border-stone-200 p-3.5">
            <input type="search" placeholder="Buscar por cliente o tipo de evento" aria-label="Buscar" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </div>
          {error && <Aviso tipo="error" className="m-3.5">{error}</Aviso>}
          {cargando && !cotizaciones.length ? (
            <Vacio>Cargando…</Vacio>
          ) : (
            <DataTable
              columnas={columnas}
              datos={visibles}
              vacio={texto ? 'No hay resultados para la búsqueda.' : 'No hay cotizaciones aceptadas.'}
              seleccionadoId={seleccionadaId}
              onSeleccionar={seleccionar}
            />
          )}
        </Panel>
        <Panel lateral>
          {aviso && <Aviso tipo="success">{aviso}</Aviso>}
          {seleccionada ? (
            <DetalleAbonos key={seleccionada.id} cotizacion={seleccionada} onRegistrado={alRegistrar} onFirmado={alFirmar} onCambio={recargar} />
          ) : (
            <>
              <Antetitulo>Detalle</Antetitulo>
              <Vacio>Selecciona una cotización para ver sus abonos.</Vacio>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}

// RF-08 y RF-09: el contrato (enviar o reenviar y registrar la firma), y el total, abono mínimo (50%), abono
// actual (se expande con cada abono), saldo pendiente y el formulario para registrar un abono, que aparece
// cuando el contrato está firmado. El monto no puede superar el saldo y la fecha va entre el día de la
// aceptación y hoy (el backend valida lo mismo).
function DetalleAbonos({ cotizacion: c, onRegistrado, onFirmado, onCambio }) {
  const { solicitud } = c;
  const confirmado = solicitud.estado === 'confirmado';
  const [monto, setMonto] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [errores, setErrores] = useState({});
  const [error, setError] = useState('');
  const [registrando, setRegistrando] = useState(false);
  // abono cuyo comprobante se está enviando y el resultado del último envío
  const [enviandoId, setEnviandoId] = useState(null);
  const [avisoComprobante, setAvisoComprobante] = useState(null);
  const pagada = c.saldoPendiente <= 0;
  // Atajo para el siguiente 50%: lo que falta para el primer 50% o, si ya se pagó, para el 50% restante.
  // Solo llena el monto; igual hay que registrarlo
  const mitad = Math.ceil(c.abonoMinimo);
  const enPrimerMitad = c.abonoActual < mitad;
  const atajo = enPrimerMitad ? mitad - c.abonoActual : c.saldoPendiente;

  async function registrar(event) {
    event.preventDefault();
    setRegistrando(true);
    setErrores({});
    setError('');
    try {
      const actualizada = await abonoClienteService.registrar({ cotizacionId: c.id, monto: Number(monto), fecha });
      onRegistrado(actualizada, Number(monto));
      setMonto('');
      setFecha(hoy());
    } catch (e) {
      setErrores(e.data?.errores || {});
      setError(e.message);
    } finally {
      setRegistrando(false);
    }
  }

  async function enviarComprobante(abono) {
    setEnviandoId(abono.id);
    setAvisoComprobante(null);
    try {
      const { correo, numero } = await abonoClienteService.enviarComprobante(abono.id);
      setAvisoComprobante({ tipo: 'success', texto: `Comprobante N° ${numero} (abono del ${fechaDDMMAAAA(abono.fecha)}) enviado a ${correo}.` });
    } catch (e) {
      setAvisoComprobante({ tipo: 'error', texto: e.message });
    } finally {
      setEnviandoId(null);
    }
  }

  return (
    <>
      <Antetitulo className="mb-2">Cotización #{c.id}</Antetitulo>
      <h2 className="mb-2 text-xl font-bold">{solicitud.cliente}</h2>
      <div className="mb-3"><EstadoAbonos cotizacion={c} /></div>
      <ListaDatos datos={[
        ['Solicitud', `#${solicitud.id} · ${solicitud.tipoEvento || 'Sin tipo de evento'}`],
        ['Fecha', solicitud.fecha ? formatearFecha(solicitud.fecha) : '—'],
        ['Horario', formatearHorario(solicitud) || '—']
      ]} />

      <Contrato cotizacion={c} confirmado={confirmado} onFirmado={onFirmado} onCambio={onCambio} />

      <section className="grid gap-2 border-t border-stone-200 pt-4 text-sm" aria-label="Abonos">
        <p className="flex justify-between text-base font-bold">
          <span>Total</span>
          <span>{formatoPrecio.format(c.total)}</span>
        </p>
        <p className="flex justify-between">
          <span className="text-stone-600">Abono mínimo</span>
          <span className="whitespace-nowrap font-medium">{formatoPrecio.format(c.abonoMinimo)}</span>
        </p>
        <details className="group">
          <summary className="flex cursor-pointer list-none justify-between">
            <span className="text-stone-600">
              Abono actual <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">▸</span>
            </span>
            <span className="whitespace-nowrap font-medium">{formatoPrecio.format(c.abonoActual)}</span>
          </summary>
          {c.abonos.length ? (
            <ul className="mt-2 grid gap-1 rounded-md bg-stone-50 px-3 py-2 text-xs">
              {c.abonos.map((abono) => (
                <li key={abono.id} className="flex items-center justify-between gap-2">
                  <span className="text-stone-600">{fechaDDMMAAAA(abono.fecha)}</span>
                  <span className="ml-auto whitespace-nowrap">{formatoPrecio.format(abono.monto)}</span>
                  <Boton
                    variante="enlace"
                    disabled={enviandoId !== null}
                    aria-label={`Enviar comprobante del abono del ${fechaDDMMAAAA(abono.fecha)}`}
                    onClick={() => enviarComprobante(abono)}
                  >
                    {enviandoId === abono.id ? 'Enviando…' : 'Enviar comprobante'}
                  </Boton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 rounded-md bg-stone-50 px-3 py-2 text-xs text-stone-500">Sin abonos registrados.</p>
          )}
        </details>
        {avisoComprobante && <Aviso tipo={avisoComprobante.tipo} className="mb-0">{avisoComprobante.texto}</Aviso>}
        <p className="flex justify-between">
          <span className="text-stone-600">Saldo pendiente</span>
          <span className="whitespace-nowrap font-medium">{formatoPrecio.format(c.saldoPendiente)}</span>
        </p>
      </section>

      {!c.contratoFirmadoEn ? (
        <p className="mt-5 border-t border-stone-200 pt-4 text-xs text-stone-500">Los abonos se registran cuando el cliente firmó el contrato.</p>
      ) : (
        <form className="mt-5 grid gap-2.5 border-t border-stone-200 pt-4" onSubmit={registrar} noValidate>
          <Campo etiqueta="Ingresar abono" error={errores.monto}>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max={c.saldoPendiente}
              step="1"
              placeholder="Monto"
              value={monto}
              disabled={pagada || registrando}
              onChange={(e) => setMonto(e.target.value)}
            />
          </Campo>
          {!pagada && atajo > 0 && (
            <Boton variante="secundario" className="justify-self-start px-3 py-1.5 text-xs" disabled={registrando} onClick={() => setMonto(String(atajo))}>
              Ingresar 50% ({formatoPrecio.format(atajo)})
            </Boton>
          )}
          <Campo etiqueta="Fecha del pago" error={errores.fecha}>
            <input
              type="date"
              min={c.aceptadaEn || undefined}
              max={hoy()}
              value={fecha}
              disabled={pagada || registrando}
              onChange={(e) => setFecha(e.target.value)}
            />
          </Campo>
          {error && !Object.keys(errores).length && <Aviso tipo="error" className="mb-0">{error}</Aviso>}
          <Boton type="submit" className="w-full" disabled={pagada || registrando || !monto || !fecha}>
            <span>{registrando ? 'Registrando…' : 'Registrar abono'}</span><span aria-hidden="true">→</span>
          </Boton>
        </form>
      )}
    </>
  );
}

// RF-09: el contrato. Producción y Comercial lo envía por correo (o lo reenvía) y, cuando el cliente responde ese
// correo con el comprobante del abono inicial, registra el contrato firmado con su fecha. Desde ahí se registran
// los abonos, y el evento se confirma solo cuando lo pagado llega al 50%
function Contrato({ cotizacion: c, confirmado, onFirmado, onCambio }) {
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [firmando, setFirmando] = useState(false);
  const [fechaFirma, setFechaFirma] = useState(hoy);
  const [errores, setErrores] = useState({});
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function enviarContrato() {
    setEnviando(true);
    setAviso(null);
    try {
      const { correo } = await abonoClienteService.enviarContrato(c.id);
      setAviso({ tipo: 'success', texto: `Contrato enviado a ${correo}.` });
      onCambio();
    } catch (e) {
      setAviso({ tipo: 'error', texto: e.message });
    } finally {
      setEnviando(false);
    }
  }

  async function firmar(event) {
    event.preventDefault();
    setGuardando(true);
    setErrores({});
    setError('');
    try {
      onFirmado(await abonoClienteService.firmarContrato(c.id, { fechaFirma }));
    } catch (e) {
      setErrores(e.data?.errores || {});
      setError(e.message);
      setGuardando(false);
    }
  }

  if (c.contratoFirmadoEn || confirmado) {
    return (
      <section className="mb-4 border-t border-stone-200 pt-4" aria-label="Contrato">
        <Antetitulo className="mb-1.5">Contrato</Antetitulo>
        <Aviso tipo="success" className="mb-0">
          {c.contratoFirmadoEn ? `Contrato firmado el ${fechaDDMMAAAA(c.contratoFirmadoEn.slice(0, 10))}.` : 'Contrato firmado.'}
          {confirmado ? ' Evento confirmado.' : ' El evento se confirma cuando lo pagado llegue al 50%.'}
        </Aviso>
      </section>
    );
  }

  return (
    <section className="mb-4 grid gap-2.5 border-t border-stone-200 pt-4 text-sm" aria-label="Contrato">
      <Antetitulo>Contrato</Antetitulo>
      <p className="text-stone-600">{c.contratoEnviadoEn ? `Enviado al cliente el ${fechaHora(c.contratoEnviadoEn)}.` : 'Aún no se envía al cliente.'}</p>
      {aviso && <Aviso tipo={aviso.tipo} className="mb-0">{aviso.texto}</Aviso>}
      <Boton variante="secundario" className="justify-self-start px-3 py-1.5 text-xs" disabled={enviando || guardando} onClick={enviarContrato}>
        {enviando ? 'Enviando…' : c.contratoEnviadoEn ? 'Reenviar contrato' : 'Enviar contrato por correo'}
      </Boton>

      {!firmando ? (
        <div className="grid gap-1.5">
          <Boton className="w-full" disabled={enviando || !c.contratoEnviadoEn} onClick={() => setFirmando(true)}>
            <span>Contrato firmado</span><span aria-hidden="true">→</span>
          </Boton>
          <p className="text-xs text-stone-500">
            {c.contratoEnviadoEn
              ? 'Márcalo cuando el cliente responda el correo del contrato con el comprobante del abono inicial.'
              : 'Primero envía el contrato: el cliente lo firma respondiendo ese correo.'}
          </p>
        </div>
      ) : (
        <form className="grid gap-2.5 rounded-md border border-stone-200 p-3" onSubmit={firmar} noValidate>
          <Antetitulo>Contrato firmado</Antetitulo>
          <Campo etiqueta="Fecha de firma" error={errores.fechaFirma}>
            <input type="date" min={c.aceptadaEn || undefined} max={hoy()} value={fechaFirma} disabled={guardando} onChange={(e) => setFechaFirma(e.target.value)} />
          </Campo>
          {error && !Object.keys(errores).length && <Aviso tipo="error" className="mb-0">{error}</Aviso>}
          <div className="flex gap-2.5">
            <Boton type="submit" className="flex-1" disabled={guardando || !fechaFirma}>
              <span>{guardando ? 'Guardando…' : 'Registrar firma'}</span><span aria-hidden="true">→</span>
            </Boton>
            <Boton variante="secundario" disabled={guardando} onClick={() => { setFirmando(false); setErrores({}); setError(''); }}>Cancelar</Boton>
          </div>
        </form>
      )}
    </section>
  );
}
