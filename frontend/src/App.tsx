import { lazy, Suspense } from 'react'
import { Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom'
import type { Rol } from './api/tipos'
import { useAuth } from './auth/AuthProvider'
import { destinoLegal } from './paginas/legal/documentos'
import { RUTA_ACTIVIDAD, RUTA_AJUSTES, RUTA_CAJA, RUTA_CAJA_ADMIN, RUTA_CARTERA, RUTA_COOKIES, RUTA_CORRECCIONES, RUTA_COSTOS, RUTA_INFORMACION_LEGAL, RUTA_PANEL, RUTA_POLITICA_DATOS, RUTA_PRECIOS_COMPRA, RUTA_TERMINOS, RUTA_UNIVERSALES, rutaInicio } from './rutas'
import Layout from './componentes/Layout'
import Login from './paginas/Login'

// Cada pantalla va en su propio paquete: cada rol descarga solo lo que abre (el mostrador no baja
// logística, administración ni contabilidad). Layout las espera con un Suspense; main.tsx recarga
// si, tras un despliegue, el paquete de una pantalla ya no existe.
const Agotados = lazy(() => import('./paginas/Agotados'))
const Costos = lazy(() => import('./paginas/consulta/Costos'))
const Venta = lazy(() => import('./paginas/mostrador/Venta'))
const CierreDia = lazy(() => import('./paginas/mostrador/CierreDia'))
const Cartera = lazy(() => import('./paginas/cartera/Cartera'))
const CarteraCliente = lazy(() => import('./paginas/cartera/CarteraCliente'))
const Ingresos = lazy(() => import('./paginas/logistica/Ingresos'))
const IngresoDetalle = lazy(() => import('./paginas/logistica/IngresoDetalle'))
const Etiquetas = lazy(() => import('./paginas/logistica/Etiquetas'))
const Ajustes = lazy(() => import('./paginas/logistica/Ajustes'))
const Productos = lazy(() => import('./paginas/Productos'))
const Catalogos = lazy(() => import('./paginas/admin/Catalogos'))
const Usuarios = lazy(() => import('./paginas/admin/Usuarios'))
const Clientes = lazy(() => import('./paginas/admin/Clientes'))
const Auditoria = lazy(() => import('./paginas/admin/Auditoria'))
const Actividad = lazy(() => import('./paginas/admin/Actividad')) // S-180
const Configuracion = lazy(() => import('./paginas/admin/Configuracion'))
const Caja = lazy(() => import('./paginas/admin/Caja'))
const CorreccionesIngreso = lazy(() => import('./paginas/admin/CorreccionesIngreso'))
const Vencimientos = lazy(() => import('./paginas/contable/Vencimientos'))
const Saldos = lazy(() => import('./paginas/contable/Saldos'))
const ProveedorCuenta = lazy(() => import('./paginas/contable/ProveedorCuenta'))
const ClienteCuenta = lazy(() => import('./paginas/contable/ClienteCuenta'))
const Informes = lazy(() => import('./paginas/contable/Informes'))
const ComparativoContable = lazy(() => import('./paginas/contable/Comparativo')) // S-147
const RecaudosContable = lazy(() => import('./paginas/contable/Recaudos')) // S-76
// RF-23: el panel (con sus gráficos) también; tiene su propio aviso de carga.
const Panel = lazy(() => import('./paginas/admin/Panel'))
// S-159: los textos legales (Markdown de docs/legal/) van en su paquete: el Login no los descarga.
const PaginaLegal = lazy(() => import('./paginas/legal/PaginaLegal'))

/** Protege un grupo de rutas por rol (el backend vuelve a validar cada endpoint). */
function ConRol({ roles }: { roles: Rol[] }) {
  const { tieneRol, usuario } = useAuth()
  if (!usuario) return <Navigate to="/login" replace />
  return tieneRol(...roles) ? <Outlet /> : <Navigate to={rutaInicio(usuario.rol)} replace />
}

export default function App() {
  const { usuario, cargando } = useAuth()
  if (cargando) return <div className="cargando">Cargando…</div>

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* S-159, S-187: una página pública con las tres políticas. Las rutas viejas abren su sección. */}
      <Route element={<Suspense fallback={<div className="cargando">Cargando…</div>}><Outlet /></Suspense>}>
        <Route path={RUTA_INFORMACION_LEGAL} element={<PaginaLegal />} />
        <Route path={RUTA_POLITICA_DATOS} element={<Navigate to={destinoLegal('datos')} replace />} />
        <Route path={RUTA_TERMINOS} element={<Navigate to={destinoLegal('terminos')} replace />} />
        <Route path={RUTA_COOKIES} element={<Navigate to={destinoLegal('cookies')} replace />} />
      </Route>
      <Route element={usuario ? <Layout /> : <Navigate to="/login" replace />}>
        <Route path="/" element={<Navigate to={usuario ? rutaInicio(usuario.rol) : '/login'} replace />} />
        <Route element={<ConRol roles={['logistica', 'mostrador']} />}>
          <Route path="/productos" element={<Productos />} />
        </Route>
        {/* S-82: los universales viven en Inventario; los enlaces viejos llevan allá (con el grupo desplegado). */}
        <Route path={RUTA_UNIVERSALES} element={<Navigate to="/productos" replace />} />
        <Route path={`${RUTA_UNIVERSALES}/:id`} element={<RedirigirUniversal />} />
        <Route path="/admin/universales" element={<Navigate to="/productos" replace />} />
        <Route path="/admin/universales/:id" element={<RedirigirUniversal />} />
        <Route element={<ConRol roles={['contable']} />}>
          <Route path="/contable/comparativo" element={<ComparativoContable />} />
          <Route path="/contable/vencimientos" element={<Vencimientos />} />
          <Route path="/contable/cuentas-por-pagar" element={<Saldos de="proveedores" />} />
          <Route path="/contable/proveedores/:id" element={<ProveedorCuenta />} />
          <Route path="/contable/cartera" element={<Saldos de="clientes" />} />
          <Route path="/contable/clientes/:id" element={<ClienteCuenta />} />
          <Route path="/contable/informes" element={<Informes />} />
          <Route path="/contable/recaudos" element={<RecaudosContable />} />
        </Route>
        <Route element={<ConRol roles={['mostrador']} />}>
          <Route path="/mostrador/venta" element={<Venta />} />
        </Route>
        <Route element={<ConRol roles={['mostrador', 'admin']} />}>
          <Route path={RUTA_CARTERA} element={<Cartera />} />
          <Route path={`${RUTA_CARTERA}/:clienteId`} element={<CarteraCliente />} />
          {/* RF-25 / RF-26 (S-54): caja del día; el admin pasa a su Caja (consulta). Logística, a su inicio. */}
          <Route path={RUTA_CAJA} element={<CierreDia />} />
        </Route>
        <Route element={<ConRol roles={['logistica']} />}>
          <Route path="/logistica/ingresos" element={<Ingresos />} />
          <Route path="/logistica/ingresos/:id" element={<IngresoDetalle />} />
          <Route path={RUTA_PRECIOS_COMPRA} element={<Navigate to={RUTA_COSTOS} replace />} />
          <Route path="/logistica/etiquetas" element={<Etiquetas />} />
        </Route>
        <Route element={<ConRol roles={['logistica', 'admin']} />}>
          <Route path={RUTA_AJUSTES} element={<Ajustes />} />
          {/* S-138: logística ve y edita proveedores y categorías (no borra); el resto de /admin sigue solo del admin. */}
          <Route path="/admin/catalogos" element={<Catalogos />} />
          <Route path="/agotados" element={<Agotados />} />
          {/* S-71: historial de costos (ver-historial-costos: admin y logística; el mostrador vuelve a su inicio). */}
          <Route path={RUTA_COSTOS} element={<Costos />} />
        </Route>
        <Route element={<ConRol roles={['admin']} />}>
          <Route path={RUTA_PANEL} element={<Suspense fallback={<div className="cargando">Cargando el panel…</div>}><Panel /></Suspense>} />
          <Route path="/admin/referencias" element={<Navigate to="/productos" replace />} />
          <Route path="/admin/usuarios" element={<Usuarios />} />
          <Route path="/admin/clientes" element={<Clientes />} />
          <Route path="/admin/auditoria" element={<Auditoria />} />
          {/* S-180: historial de actividad de los usuarios (también en la campana). */}
          <Route path={RUTA_ACTIVIDAD} element={<Actividad />} />
          {/* RF-28: correcciones de ingresos confirmados (solo consulta). */}
          <Route path={RUTA_CORRECCIONES} element={<CorreccionesIngreso />} />
          <Route path="/admin/configuracion" element={<Configuracion />} />
          {/* RF-25 a RF-27: Caja del admin (día en consulta, mes, cuentas y categorías, empleados). */}
          <Route path={RUTA_CAJA_ADMIN} element={<Caja />} />
        </Route>
        <Route path="*" element={<Navigate to={usuario ? rutaInicio(usuario.rol) : '/login'} replace />} />
      </Route>
    </Routes>
  )
}

/** S-82: /universales/:id (y /admin/universales/:id) abre Inventario con ese universal desplegado. */
function RedirigirUniversal() {
  const { id } = useParams()
  return <Navigate to={id && /^\d+$/.test(id) ? `/productos?universal=${id}` : '/productos'} replace />
}
