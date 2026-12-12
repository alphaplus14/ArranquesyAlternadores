import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { useAuth } from '../auth/AuthProvider'
import { useAviso } from './Avisos'
import { useVencimientos } from '../hooks/useVencimientos'
import { RUTA_ACTIVIDAD, RUTA_AJUSTES, RUTA_CAJA, RUTA_CAJA_ADMIN, RUTA_CARTERA, RUTA_CORRECCIONES, RUTA_COSTOS, RUTA_PANEL, rutaInicio } from '../rutas'
import { useVerCostos } from '../hooks/useVerCostos'
import Logo from './Logo'
import Icono, { type IconoNombre } from './Icono'
import MiCuenta from './MiCuenta'
import DialogoPreferencias from '../preferencias/DialogoPreferencias'
import { admitePreferencias, useMenuPlegado } from '../preferencias/preferencias'
import MenuUsuario from './MenuUsuario'
import { BotonCentroAlertas, useCerrarCampanaAlNavegar } from './CentroAlertas'
import MenuLegal from '../paginas/legal/MenuLegal'
import { hayDialogoAbierto } from './foco'
import ErrorPantalla from './ErrorPantalla'
import FranjaDiasSinCerrar from './FranjaDiasSinCerrar'
import ActividadCampana from './actividad/ActividadCampana'
import { esDeDiaAnterior, useVentasAbiertas } from '../hooks/useVentasAbiertas'

interface GrupoMenu {
  etiqueta: string
  items: ItemMenu[]
  /** S-119: grupo sin título (el primero del admin): siempre a la vista, no se pliega. */
  sinTitulo?: boolean
}

interface ItemMenu {
  to: string
  texto: string
  icono: IconoNombre
  fin?: boolean
  /** S-79: otras rutas (por prefijo) que también marcan este ítem activo, p. ej. la cuenta de un proveedor. */
  tambien?: string[]
  /** S-40: punto de aviso con su texto accesible. */
  alerta?: string
  /** RF-30: vencidas y por vencer (contable). */
  contador?: number
}

export default function Layout() {
  const { usuario, salir, tieneRol, inicioDeSesion, terminarInicioDeSesion } = useAuth()
  const aviso = useAviso()
  // 401/419 = sesión ya vencida (nada que avisar); sin respuesta = el servidor no se enteró del cierre.
  const cerrarSesion = () => {
    void salir().catch((e: unknown) => {
      if (isAxiosError(e) && !e.response) aviso.mostrar('atencion', 'No se pudo cerrar la sesión en el sistema. Si el equipo es compartido, cierre el navegador.')
    })
  }
  const ubicacion = useLocation()
  // S-122: la franja de días sin cerrar va fija sobre Caja, Venta y Cartera y, al iniciar sesión, sobre la
  // primera pantalla (hasta que se cambie de pantalla). Nunca en logística ni en pantallas sin caja.
  const [pantallaInicial] = useState(ubicacion.pathname)
  useEffect(() => {
    if (inicioDeSesion && ubicacion.pathname !== pantallaInicial) terminarInicioDeSesion()
  }, [inicioDeSesion, ubicacion.pathname, pantallaInicial, terminarInicioDeSesion])
  const ruta = ubicacion.pathname
  const conCaja = ruta === RUTA_CAJA || ruta === RUTA_CAJA_ADMIN || ruta === '/mostrador/venta' || ruta === RUTA_CARTERA || ruta.startsWith(`${RUTA_CARTERA}/`)
  const verFranja = conCaja || (inicioDeSesion && ruta === pantallaInicial)
  const [abierto, setAbierto] = useState(true)
  const [editandoCuenta, setEditandoCuenta] = useState(false)
  // Grupos del menú que la persona plegó o desplegó a mano (true = desplegado). Solo en memoria del componente.
  const [gruposManual, setGruposManual] = useState<Record<string, boolean>>({})
  const [editandoPreferencias, setEditandoPreferencias] = useState(false)
  const menuPlegado = useMenuPlegado()

  // S-119: el aspecto del administrador (admin.css) vive bajo html.app-admin: así también alcanza los diálogos y el
  // centro de alertas, que se pintan en un portal fuera del layout. Los demás roles no la tienen y se ven igual que antes.
  const esAdmin = usuario?.rol === 'admin'
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('app-admin', esAdmin)
    return () => document.documentElement.classList.remove('app-admin')
  }, [esAdmin])
  // S-185: el contable no usa el aspecto del admin, solo las reglas de la campana con «Novedades» (admin.css, sección 25).
  const soloContable = usuario?.rol === 'contable' // (esContable de abajo también deja pasar al admin)
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('app-contable', soloContable)
    return () => document.documentElement.classList.remove('app-contable')
  }, [soloContable])

  const esContable = tieneRol('contable')
  const vencimientos = useVencimientos({ enabled: esContable })
  const verCostos = useVerCostos()
  const avisos = vencimientos.data?.totales.todas.cantidad

  // Por debajo del corte el menú es un cajón: se cierra al cambiar de pantalla. El admin pasa a cajón a 860 px (S-119).
  useEffect(() => {
    if (window.innerWidth < (esAdmin ? 861 : 960)) setAbierto(false)
  }, [ubicacion.pathname, esAdmin])

  // H-11: la campana (hoja sobre la pantalla en un celular) se cierra al cambiar de pantalla.
  useCerrarCampanaAlNavegar(ubicacion.pathname)

  // H-20, B-01: con el cajón abierto, Escape lo cierra, el fondo no se desplaza y el foco entra al menú y vuelve al botón.
  const botonMenu = useRef<HTMLButtonElement>(null)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!abierto || !window.matchMedia?.(`(max-width: ${esAdmin ? 860 : 959}px)`).matches) return
    const cerrar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || hayDialogoAbierto()) return
      setAbierto(false)
      botonMenu.current?.focus()
    }
    const anterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', cerrar)
    // Solo si la persona lo abrió con el botón (al cargar la página no se le quita el foco a nadie).
    if (document.activeElement === botonMenu.current) {
      nav.current?.querySelector<HTMLElement>('a')?.focus({ preventScroll: true })
      if (!nav.current?.contains(document.activeElement)) nav.current?.focus({ preventScroll: true })
    }
    return () => {
      document.removeEventListener('keydown', cerrar)
      document.body.style.overflow = anterior
    }
  }, [abierto, esAdmin])

  // S-40: ventas abiertas desde un día anterior, del mostrador. S-43: solo el mostrador vende; el
  // admin no ve "Venta" ni consulta sus ventas abiertas para el punto de alerta.
  const vende = usuario?.rol === 'mostrador'
  const abiertas = useVentasAbiertas(vende)
  // S-46: solo avisan las que tienen ítems vigentes (las vacías se descartan solas, sin avisos).
  const hayVentasViejas = (abiertas.data ?? []).some((v) => v.items_count > 0 && esDeDiaAnterior(v))

  // RF-30 y S-147: el módulo contable (el admin también lo ve). «Comparativo» va justo debajo de «Informes».
  const itemsContable: ItemMenu[] = [
    { to: '/contable/vencimientos', texto: 'Vencimientos', icono: 'agotados', contador: avisos },
    { to: '/contable/cuentas-por-pagar', texto: 'Cuentas por pagar', icono: 'ingreso', tambien: ['/contable/proveedores'] },
    { to: '/contable/cartera', texto: 'Cartera de clientes', icono: 'persona', tambien: ['/contable/clientes'] },
    { to: '/contable/informes', texto: 'Informes', icono: 'auditoria' },
    { to: '/contable/comparativo', texto: 'Comparativo', icono: 'panel' }, // S-147: debajo de Informes
    { to: '/contable/recaudos', texto: 'Recaudos de cartera SAS', icono: 'billetera' }, // S-76; S-105: SAS
  ]
  // S-71: "Costos por producto" solo con ver-historial-costos (admin y logística).
  const itemsCostos: ItemMenu[] = verCostos.historial ? [{ to: RUTA_COSTOS, texto: 'Costos por producto', icono: 'ingreso' }] : []

  // S-119: el admin ve los MISMOS ítems de siempre, agrupados como el boceto: sin título (Panel, Inventario, Compras),
  // Dinero, Control, Contable y Administración. Sin Venta ni Etiquetas (S-43). Los grupos con título se pliegan.
  const gruposAdmin: GrupoMenu[] = [
    {
      etiqueta: 'Principal',
      sinTitulo: true,
      items: [
        { to: RUTA_PANEL, texto: 'Panel', icono: 'panel' }, // RF-23: su inicio
        { to: '/productos', texto: 'Inventario', icono: 'caja', fin: true },
        { to: '/logistica/ingresos', texto: 'Compras', icono: 'ingreso', fin: true },
      ],
    },
    {
      etiqueta: 'Dinero',
      items: [
        { to: RUTA_CAJA_ADMIN, texto: 'Caja', icono: 'caja-diaria' }, // RF-25 a RF-27
        { to: RUTA_CARTERA, texto: 'Cartera', icono: 'billetera' }, // RF-15 / S-30
      ],
    },
    {
      etiqueta: 'Control',
      items: [
        { to: RUTA_AJUSTES, texto: 'Historial de movimientos', icono: 'inventario' }, // RF-21, S-44
        { to: '/agotados', texto: 'Agotados y mínimos', icono: 'agotados' }, // S-28
        ...itemsCostos,
        { to: RUTA_ACTIVIDAD, texto: 'Actividad', icono: 'historial' }, // S-180
        { to: '/admin/auditoria', texto: 'Auditoría', icono: 'auditoria' },
        { to: RUTA_CORRECCIONES, texto: 'Correcciones de ingresos', icono: 'ingreso' }, // RF-28
      ],
    },
    { etiqueta: 'Contable', items: itemsContable },
    {
      etiqueta: 'Administración',
      items: [
        { to: '/admin/catalogos', texto: 'Proveedores y categorías', icono: 'catalogo' },
        { to: '/admin/clientes', texto: 'Clientes', icono: 'persona' },
        { to: '/admin/usuarios', texto: 'Usuarios', icono: 'usuarios' },
        { to: '/admin/configuracion', texto: 'Configuración', icono: 'configuracion' }, // RF-22
      ],
    },
  ]

  // Mostrador, logística y contable (el admin usa gruposAdmin). Orden: Mostrador, Productos, Logística, Contable,
  // Consulta. Qué ve cada rol no cambia.
  const gruposPorRol: GrupoMenu[] = [
    tieneRol('mostrador')
      ? {
          etiqueta: 'Mostrador',
          items: [
            ...(vende ? [{ to: '/mostrador/venta', texto: 'Venta', icono: 'venta', alerta: hayVentasViejas ? 'Hay ventas abiertas de días anteriores' : undefined } as ItemMenu] : []),
            { to: RUTA_CARTERA, texto: 'Cartera', icono: 'billetera' }, // RF-15 / S-30
            // RF-25 / RF-26: el mostrador cierra su caja; el admin la consulta desde Dinero › Caja.
            ...(vende ? [{ to: RUTA_CAJA, texto: 'Caja', icono: 'caja-diaria' } as ItemMenu] : []),
          ],
        }
      : null,
    // El backend (/inventario, /categorias) es de admin, logística y mostrador; el contable no lo ve.
    tieneRol('logistica', 'mostrador')
      ? { etiqueta: 'Productos', items: [{ to: '/productos', texto: 'Inventario', icono: 'caja', fin: true }] }
      : null,
    tieneRol('logistica')
      ? {
          etiqueta: 'Logística',
          items: [
            { to: '/logistica/ingresos', texto: 'Compras', icono: 'ingreso', fin: true },
            { to: '/logistica/etiquetas', texto: 'Etiquetas', icono: 'etiqueta' },
            // RF-21. S-63: "Ajustes" se llama "Movimientos" (el admin lo ve como «Historial de movimientos», S-44).
            { to: RUTA_AJUSTES, texto: 'Movimientos', icono: 'inventario' },
            // S-82: los códigos universales se ven y gestionan dentro de Inventario (sin ítem propio).
            // S-138: logística ve y edita proveedores y categorías (el admin los tiene en Administración).
            { to: '/admin/catalogos', texto: 'Proveedores y categorías', icono: 'catalogo' },
          ],
        }
      : null,
    esContable ? { etiqueta: 'Contable', items: itemsContable } : null,
    // S-28: agotados y mínimos son de logística y admin; sin ellos, la sección Consulta no aparece.
    // S-71: el mostrador no tiene Consulta.
    tieneRol('logistica')
      ? {
          etiqueta: 'Consulta',
          items: [{ to: '/agotados', texto: 'Agotados y mínimos', icono: 'agotados' }, ...itemsCostos],
        }
      : null,
  ].filter((g): g is GrupoMenu => g !== null)
  const grupos = esAdmin ? gruposAdmin : gruposPorRol

  // Grupos plegables: siempre para el admin (todos nacen desplegados); logística y contable los
  // tienen plegados solo si lo piden en sus preferencias (S-70). El mostrador no tiene preferencias.
  const plegable = esAdmin || menuPlegado
  const bajo = (ruta: string) => ubicacion.pathname === ruta || ubicacion.pathname.startsWith(`${ruta}/`)
  const porPrefijo = (item: ItemMenu) => (item.tambien ?? []).some(bajo)
  const esRutaActiva = (item: ItemMenu) => (item.fin ? ubicacion.pathname === item.to : bajo(item.to)) || porPrefijo(item)

  return (
    <div className={abierto ? 'marco menu-abierto' : 'marco'}>
      <header className="barra-superior">
        <button ref={botonMenu} type="button" className="icono-boton" aria-label="Abrir o cerrar el menú" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
          <Icono nombre="menu" />
        </button>
        <Link to={usuario ? rutaInicio(usuario.rol) : '/login'} className="logo-enlace" aria-label="Ir al inicio">
          <Logo className="logo-empresa" />
        </Link>
        <span className="barra-espacio" />
        {/* S-158: la campana del centro de alertas, siempre visible, junto a la pastilla del usuario. */}
        <BotonCentroAlertas />
        {usuario && (
          <MenuUsuario
            usuario={usuario}
            onEditarCuenta={usuario.rol === 'admin' ? () => setEditandoCuenta(true) : undefined}
            onPreferencias={admitePreferencias(usuario.rol) ? () => setEditandoPreferencias(true) : undefined}
            onSalir={cerrarSesion}
          />
        )}
      </header>

      <div className="cuerpo">
        <nav ref={nav} tabIndex={-1} className="menu" aria-label="Menú principal">
          <div className="menu-interior">
            {grupos.map((grupo) => {
              // Cada grupo se pliega y despliega con un clic en su título. Por defecto están desplegados;
              // con la preferencia "menú plegado" nacen plegados, salvo el de la pantalla actual.
              const activo = grupo.items.some(esRutaActiva)
              const desplegado = grupo.sinTitulo || !plegable || (gruposManual[grupo.etiqueta] ?? (!menuPlegado || activo))
              const idLista = `menu-grupo-${grupo.etiqueta.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}`
              return (
              <div key={grupo.etiqueta}>
                {grupo.sinTitulo ? null : plegable ? (
                  <button
                    type="button"
                    className="menu-grupo menu-grupo-boton"
                    aria-expanded={desplegado}
                    aria-controls={idLista}
                    title={activo ? 'Contiene la pantalla actual' : undefined}
                    onClick={() => setGruposManual((g) => ({ ...g, [grupo.etiqueta]: !desplegado }))}
                  >
                    <span>{grupo.etiqueta}</span>
                    <Icono nombre="chevron" />
                  </button>
                ) : (
                  <div className="menu-grupo">{grupo.etiqueta}</div>
                )}
                <div id={idLista} hidden={!desplegado}>
                {grupo.items.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.fin} className={({ isActive }) => (isActive || porPrefijo(item) ? 'active' : '')}>
                    <Icono nombre={item.icono} />
                    <span>{item.texto}</span>
                    {item.alerta && <span className="punto-alerta" title={item.alerta}><span className="solo-lector">{item.alerta}</span></span>}
                    {item.contador != null && item.contador > 0 && (
                      <span className="menu-contador" title={`${item.contador} avisos`}>{item.contador}</span>
                    )}
                  </NavLink>
                ))}
                </div>
              </div>
              )
            })}
          </div>
          {/* S-187: escudo fijo en la esquina inferior izquierda; abre la página única de información legal. */}
          <MenuLegal esquina />
        </nav>
        <button type="button" className="velo" aria-label="Cerrar el menú" tabIndex={-1} onClick={() => setAbierto(false)} />
        <main className="contenido">
          {/* S-180: con el admin la franja no va en el contenido: es una alerta fija de la campana (abajo). */}
          {verFranja && !esAdmin && <FranjaDiasSinCerrar key={ubicacion.pathname} />}
          {/* Cada pantalla llega en su propio paquete (App.tsx): el menú se queda mientras carga. */}
          {/* Si una pantalla falla, aviso con "Recargar" en vez de dejar todo en blanco. */}
          <ErrorPantalla clave={ubicacion.pathname}>
            <Suspense fallback={<div className="cargando">Cargando…</div>}>
              <Outlet />
            </Suspense>
          </ErrorPantalla>
        </main>
      </div>
      {/* S-180: el admin tiene la actividad en la campana y ve ahí los días sin cerrar, en cualquier pantalla. S-185: el contable
          tiene «Novedades» (solo los recaudos de cartera SAS), sin los días sin cerrar. */}
      {(esAdmin || soloContable) && usuario && <ActividadCampana miId={usuario.id} />}
      {esAdmin && <FranjaDiasSinCerrar />}
      {editandoCuenta && <MiCuenta onCerrar={() => setEditandoCuenta(false)} />}
      {editandoPreferencias && <DialogoPreferencias onCerrar={() => setEditandoPreferencias(false)} />}
    </div>
  )
}
