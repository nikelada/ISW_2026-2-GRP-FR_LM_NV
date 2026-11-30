import { useEffect, useState } from 'react';
import EventosLayout from './components/EventosLayout.jsx';
import Boton from './components/ui/Boton.jsx';
import AbonosPage from './pages/AbonosPage.jsx';
import AuthPage from './pages/AuthPage.jsx';
import CalendarioPage from './pages/CalendarioPage.jsx';
import CambiosPage from './pages/CambiosPage.jsx';
import ClientesPage from './pages/ClientesPage.jsx';
import CotizacionesPage from './pages/CotizacionesPage.jsx';
import HistorialPage from './pages/HistorialPage.jsx';
import TiposEventoPage from './pages/TiposEventoPage.jsx';
import ServiciosPage from './pages/ServiciosPage.jsx';
import SolicitudesPage from './pages/SolicitudesPage.jsx';
import InventarioPage from './pages/InventarioPage.jsx';
import OperacionesPage from './pages/OperacionesPage.jsx';
import UbicacionesPage from './pages/UbicacionesPage.jsx';
import PersonalPage from './pages/PersonalPage.jsx';
import { getCurrentUser } from './services/authService.js';
import * as cambioService from './services/cambioService.js';
import * as cotizacionService from './services/cotizacionService.js';
import { esGerencia, esProduccion } from './utils/roles.js';
import { clearSession, getStoredSession } from './utils/session.js';

// Secciones del menú en el orden del proceso
const SECCIONES = [
  { clave: 'clientes', titulo: 'Clientes', Pagina: ClientesPage, roles: ['usuario', 'admin'] },
  { clave: 'solicitudes', titulo: 'Solicitudes', Pagina: SolicitudesPage, roles: ['usuario', 'admin'] },
  { clave: 'calendario', titulo: 'Calendario', Pagina: CalendarioPage, roles: ['usuario', 'manager', 'admin'] },
  { clave: 'cambios', titulo: 'Cambios', Pagina: CambiosPage, roles: ['usuario', 'manager', 'admin'] },
  { clave: 'historial', titulo: 'Historial', Pagina: HistorialPage, roles: ['usuario', 'admin'] },
  { clave: 'tipos-evento', titulo: 'Tipos de evento', Pagina: TiposEventoPage, roles: ['usuario', 'admin'] },
  { clave: 'servicios', titulo: 'Servicios', Pagina: ServiciosPage, roles: ['usuario', 'manager', 'admin'] },
  { clave: 'cotizaciones', titulo: 'Cotizaciones', Pagina: CotizacionesPage, roles: ['usuario', 'manager', 'admin'] },
  { clave: 'abonos', titulo: 'Abonos', Pagina: AbonosPage, roles: ['usuario', 'admin'] },
  { clave: 'inventario', titulo: 'Inventario', Pagina: InventarioPage, roles: ['manager', 'admin'] },
  { clave: 'ubicaciones', titulo: 'Ubicaciones', Pagina: UbicacionesPage, roles: ['admin'] },
  { clave: 'operaciones', titulo: 'Operaciones', Pagina: OperacionesPage, roles: ['manager', 'admin'] },
  { clave: 'personal', titulo: 'Personal', Pagina: PersonalPage, roles: ['admin'] }
];

function leerHash() {
  const [clave, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return SECCIONES.some((s) => s.clave === clave)
    ? { vista: clave, params: new URLSearchParams(query) }
    : { vista: SECCIONES[0].clave, params: new URLSearchParams() };
}

export default function App() {
  const [checking, setChecking] = useState(true);
  const [errorConexion, setErrorConexion] = useState('');
  const [user, setUser] = useState(null);
  const [{ vista, params }, setRuta] = useState(leerHash);
  const [pendientes, setPendientes] = useState(0);
  // Para contar de nuevo al revisar o aplicar un cambio
  const [revision, setRevision] = useState(0);
  const [cotizacionesPendientes, setCotizacionesPendientes] = useState(0);
  const seccionesPermitidas = SECCIONES.filter((s) => s.roles.includes(user?.role));
  const seccionActual =
    seccionesPermitidas.find((s) => s.clave === vista) ?? seccionesPermitidas[0];

  useEffect(() => {
    if (seccionActual && seccionActual.clave !== vista) {
      location.hash = `/${seccionActual.clave}`;
    }
  }, [seccionActual, vista]);
  
  useEffect(() => {
    if (!getStoredSession()?.token) {
      setChecking(false);
      return;
    }
    getCurrentUser()
      .then((data) => setUser(data.user))
      .catch((e) => {
        // La sesión solo se borra si ya no sirve, no si el servidor no responde
        if (e.status === 401) clearSession();
        else setErrorConexion(e.message);
      })
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    const alCambiarHash = () => setRuta(leerHash());
    window.addEventListener('hashchange', alCambiarHash);
    return () => window.removeEventListener('hashchange', alCambiarHash);
  }, []);

  // Gerencia ve en el menú cuántos cambios le faltan por revisar
  useEffect(() => {
    if (!esGerencia(user)) {
      setPendientes(0);
      return;
    }
    cambioService.listar('pendiente').then((cambios) => setPendientes(cambios.length)).catch(() => {});
  }, [user, vista, revision]);

  // Igual que Cambios: Gerencia ve cuántas cotizaciones esperan su revisión y Producción y Comercial
  // cuántas le devolvieron (modificaciones solicitadas por Gerencia o por un cambio de precio)
  useEffect(() => {
    const contar = (estado) => cotizacionService.listar({ estado }).then((cotizaciones) => cotizaciones.length);
    const conteos = [
      esGerencia(user) ? contar('pendiente_revision') : 0,
      esProduccion(user) ? contar('modificaciones_solicitadas') : 0
    ];
    Promise.all(conteos)
      .then(([enRevision, devueltas]) => setCotizacionesPendientes(enRevision + devueltas))
      .catch(() => {});
  }, [user, vista]);

  function navegar(ruta) {
    location.hash = `/${ruta}`;
  }

  function logout() {
    clearSession();
    setUser(null);
    history.replaceState(null, '', location.pathname);
    setRuta(leerHash());
  }

  if (checking) return null;
  if (errorConexion) {
    return (
      <main className="grid min-h-screen place-content-center gap-4 px-4 text-center">
        <p role="alert">{errorConexion}</p>
        <Boton variante="secundario" className="justify-self-center" onClick={() => location.reload()}>Reintentar</Boton>
      </main>
    );
  }
  if (!user) return <AuthPage onAuthenticated={setUser} />;

  if (!seccionActual) return <p>Este usuario no tiene pestañas disponibles.</p>;

  const secciones = seccionesPermitidas.map((s) => {
    if (s.clave === 'cambios' && pendientes) return { ...s, titulo: `Cambios (${pendientes})` };
    if (s.clave === 'cotizaciones' && cotizacionesPendientes) return { ...s, titulo: `Cotizaciones (${cotizacionesPendientes})` };
    return s;
  });

  return (
    <EventosLayout
      user={user}
      secciones={secciones}
      activa={seccionActual.clave}
      onNavegar={navegar}
      onLogout={logout}
    >
      <seccionActual.Pagina
        key={`${seccionActual.clave}?${params}`}
        user={user}
        params={params}
        onNavegar={navegar}
        onActualizado={() => setRevision((actual) => actual + 1)}
      />
    </EventosLayout>
  );
}
