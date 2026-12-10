import { useEffect, useState } from 'react'
import NombreTitular from '../../componentes/NombreTitular'
import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { api } from '../../api/cliente'
import { NOMBRE_RANGO, type FilaCartera, type PaginaInforme, type RangoAntiguedad, type TotalesCartera } from '../../api/tipos'
import BarraFiltros, { CampoFiltro, TextoResultados, VacioFiltros } from '../../componentes/BarraFiltros'
import ErrorCarga from '../../componentes/ErrorCarga'
import BotonFila from '../../componentes/BotonFila'
import Medida from '../../componentes/Medida'
import Resumen from '../../componentes/Resumen'
import Paginacion from '../../componentes/Paginacion'
import { hoy } from '../../componentes/fechas'
import { infoPagina } from '../../api/tipos'
import { pesos } from '../../componentes/numeros'
import { useFiltrosUrl } from '../../hooks/useFiltrosUrl'
import { useScrollLista } from '../../hooks/useScrollLista'
import { guardarVolver } from './cartera'
import '../../componentes/cartera.css'
import { TituloOculto } from '../../componentes/TituloOculto'

const RANGOS = Object.keys(NOMBRE_RANGO) as RangoAntiguedad[]

const TEXTOS = {
  proveedores: {
    titulo: 'Cuentas por pagar',
    ayuda: 'Saldo por proveedor a la fecha de corte, con antigüedad. Use «Ver cuenta» para ver las facturas y registrar pagos.',
    ruta: '/reportes/cuentas-por-pagar',
    clave: 'cuentas-por-pagar',
    titular: 'Proveedor',
    buscar: 'Buscar proveedor o NIT',
    detalle: '/contable/proveedores',
  },
  clientes: {
    titulo: 'Cartera de clientes',
    ayuda: 'Saldo por cliente de las ventas a crédito del mostrador, a la fecha de corte. Use «Ver cuenta» para ver su resumen, facturas, abonos y estado de cuenta.',
    ruta: '/reportes/cartera-clientes',
    clave: 'cartera-clientes',
    titular: 'Cliente',
    buscar: 'Buscar cliente o documento',
    detalle: '/contable/clientes',
  },
} as const

type Estado = 'todos' | 'con_vencido' | 'al_dia'

/** Atajos de la fecha de corte (America/Bogota): hoy, fin del mes anterior, fin de este mes o una fecha a elegir. */
type AtajoCorte = 'hoy' | 'fin_mes_anterior' | 'fin_mes' | 'personalizado'
const ATAJOS_CORTE: { valor: AtajoCorte; texto: string }[] = [
  { valor: 'hoy', texto: 'Hoy' },
  { valor: 'fin_mes_anterior', texto: 'Fin del mes anterior' },
  { valor: 'fin_mes', texto: 'Fin de este mes' },
  { valor: 'personalizado', texto: 'Personalizado' },
]
/** Último día del mes de `fecha` (aaaa-mm-dd) desplazado `meses`; aritmética sobre texto, sin zona del navegador. */
function finDeMes(fecha: string, meses = 0): string {
  const [a, m] = fecha.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1 + meses + 1, 0)).toISOString().slice(0, 10)
}
function fechaDeAtajo(atajo: AtajoCorte): string {
  if (atajo === 'fin_mes_anterior') return finDeMes(hoy(), -1)
  if (atajo === 'fin_mes') return finDeMes(hoy())
  return hoy()
}
function atajoDeFecha(corte: string): AtajoCorte {
  if (corte === '' || corte === hoy()) return 'hoy'
  if (corte === finDeMes(hoy(), -1)) return 'fin_mes_anterior'
  if (corte === finDeMes(hoy())) return 'fin_mes'
  return 'personalizado'
}

/**
 * RF-18 (3 y 4) y S-89: cartera de clientes o cuentas por pagar, con antigüedad, solo en pantalla.
 * Filtros en el servidor (en la URL): texto, corte, estado, antigüedad, orden y (clientes) saldo a
 * favor. Tarjetas y totales son de lo filtrado.
 */
export default function Saldos({ de }: { de: keyof typeof TEXTOS }) {
  const t = TEXTOS[de]
  const porPagar = de === 'proveedores' // RF-29: columnas compactas solo en Cuentas por pagar
  const cifra = (valor: string) => (porPagar && Number(valor) === 0 ? 'cifra cifra-cero' : 'cifra')
  const cifraVencido = (valor: string) => (porPagar && Number(valor) > 0 ? 'cifra cifra-vencida' : cifra(valor))
  const { filtros: f, fijar, pagina, irA, activos, limpiar } = useFiltrosUrl({
    q: '', corte: '', estado: 'todos', antiguedad: 'cualquiera', orden: 'nombre', a_favor: '',
  })
  const corte = f.corte || hoy()
  // El atajo vive aparte de la fecha: «Personalizado» puede coincidir con un atajo y debe seguir mostrando el calendario.
  const [atajo, setAtajo] = useState<AtajoCorte>(() => atajoDeFecha(f.corte))
  const elegirAtajo = (nuevo: AtajoCorte) => {
    setAtajo(nuevo)
    if (nuevo === 'personalizado') return
    const fecha = fechaDeAtajo(nuevo)
    fijar({ corte: fecha === hoy() ? '' : fecha })
  }
  const ubicacion = useLocation()
  const params = {
    q: f.q || undefined,
    corte,
    estado: f.estado === 'todos' ? undefined : f.estado,
    antiguedad: f.antiguedad === 'cualquiera' ? undefined : f.antiguedad,
    orden: f.orden === 'nombre' ? undefined : f.orden,
    a_favor: de === 'clientes' && f.a_favor ? 1 : undefined,
  }

  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: [t.clave, params, pagina],
    queryFn: async () => (await api.get<PaginaInforme<FilaCartera, TotalesCartera>>(t.ruta, { params: { ...params, page: pagina, por_pagina: 50 } })).data,
    // Las dos rutas usan esta pantalla: solo se conservan los datos previos de la misma.
    placeholderData: (previo, consultaPrevia) => (consultaPrevia?.queryKey[0] === t.clave ? previo : undefined),
  })
  const totales = data?.totales
  const info = data ? infoPagina(data) : null
  const refScroll = useScrollLista(!!data) // RF-29: al volver de una cuenta, la tabla queda donde estaba
  const pctVencido = totales && Number(totales.saldo) > 0 ? Math.round((Number(totales.vencido) / Number(totales.saldo)) * 100) : 0
  // La miga de la cuenta vuelve a esta lista con sus filtros.
  useEffect(() => { guardarVolver(t.detalle, `${ubicacion.pathname}${ubicacion.search}`) }, [t.detalle, ubicacion.pathname, ubicacion.search])

  return (
    <div className="pila pagina-compacta pagina-tabla-fija">
      <TituloOculto>{t.titulo}</TituloOculto>

      <Resumen
        clave={`${t.clave}-resumen`}
        compacto={(
          <>
            <span>{activos > 0 ? 'Saldo (filtrado)' : 'Saldo'} <strong>{totales ? pesos(totales.saldo) : '—'}</strong></span>
            <span className={totales && Number(totales.vencido) > 0 ? 'resumen-agotados' : ''}>Vencido <strong>{totales ? pesos(totales.vencido) : '—'}</strong></span>
            <span>Con saldo <strong>{totales?.con_saldo ?? '—'}</strong></span>
          </>
        )}
      >
        <Medida etiqueta={activos > 0 ? 'Saldo (lo filtrado)' : 'Saldo total'} valor={totales ? pesos(totales.saldo) : '—'} tono="azul" icono="billetera" />
        <Medida etiqueta="Vencido" valor={totales ? pesos(totales.vencido) : '—'} pie={totales ? `${pctVencido} % del saldo` : undefined} tono="rojo" icono="agotados" />
        <Medida etiqueta="Titulares con saldo" valor={totales?.con_saldo ?? '—'} tono="verde" icono="persona" />
      </Resumen>

      <section className="tarjeta-pagina tarjeta-tabla">
        <BarraFiltros
          busqueda={{ valor: f.q, onCambio: (q) => fijar({ q }), placeholder: t.buscar }}
          activos={activos}
          onLimpiar={limpiar}
          clase="barra-lista barra-contable"
        >
          <CampoFiltro etiqueta="Corte">
            <select value={atajo} onChange={(e) => elegirAtajo(e.target.value as AtajoCorte)}>
              {ATAJOS_CORTE.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
            </select>
          </CampoFiltro>
          {atajo === 'personalizado' && (
            <CampoFiltro etiqueta="Fecha de corte">
              <input
                type="date"
                value={corte}
                onChange={(e) => { setAtajo('personalizado'); if (e.target.value) fijar({ corte: e.target.value === hoy() ? '' : e.target.value }) }}
              />
            </CampoFiltro>
          )}
          <CampoFiltro etiqueta="Estado">
            <select value={f.estado as Estado} onChange={(e) => fijar({ estado: e.target.value })}>
              <option value="todos">Todos</option>
              <option value="con_vencido">Con vencido</option>
              <option value="al_dia">Al día</option>
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Antigüedad">
            <select value={f.antiguedad} onChange={(e) => fijar({ antiguedad: e.target.value })}>
              <option value="cualquiera">Cualquiera</option>
              <option value="mas_de_30">Más de 30 días</option>
              <option value="mas_de_60">Más de 60 días</option>
              <option value="mas_de_90">Más de 90 días</option>
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Orden">
            <select value={f.orden} onChange={(e) => fijar({ orden: e.target.value })}>
              <option value="nombre">Nombre</option>
              <option value="saldo_desc">Mayor saldo</option>
              <option value="vencido_desc">Mayor vencido</option>
            </select>
          </CampoFiltro>
          {de === 'clientes' && (
            <label className="casilla barra-filtros-check">
              <input type="checkbox" checked={!!f.a_favor} onChange={(e) => fijar({ a_favor: e.target.checked ? '1' : '' })} /> Con saldo a favor
            </label>
          )}
        </BarraFiltros>

        {info && <TextoResultados mostrando={data!.data.length} total={info.total} de={de === 'clientes' ? 'clientes' : 'proveedores'} />}
        {isError && !data && <ErrorCarga onReintentar={() => void refetch()} />}
        <div ref={refScroll} role="region" aria-label="Saldos (desplazable)" tabIndex={0} className={porPagar ? 'tabla-desplazable tabla-viva llena tabla-por-pagar' : 'tabla-desplazable tabla-viva llena'}>
          <table aria-busy={isFetching}>
            <thead>
              <tr>
                <th>{t.titular}</th>
                <th className="cifra">Saldo</th>
                <th className="cifra">Vencido</th>
                {RANGOS.map((r) => (
                  <th key={r} className="cifra">
                    {porPagar && <span className={`punto ${r}`} aria-hidden />}
                    {r === 'al_dia' ? NOMBRE_RANGO[r] : `${NOMBRE_RANGO[r]} d`}
                  </th>
                ))}
                <th className="boton-fila-columna">{porPagar ? <span className="solo-lector">Acciones</span> : 'Acciones'}</th>
              </tr>
            </thead>
            <tbody>
              {data?.data.map((fila) => {
                const titular = fila.proveedor ?? fila.cliente
                return (
                  <tr key={titular?.id}>
                    <td>
                      <div className={porPagar ? 'celda-titular' : undefined}>
                        {titular && <NombreTitular nombre={titular.nombre} />}
                        {Number(fila.a_favor) > 0 && <> <span className="chip">A favor {pesos(fila.a_favor)}</span></>}
                      </div>
                    </td>
                    <td className={cifra(fila.saldo)}><strong>{pesos(fila.saldo)}</strong></td>
                    <td className={cifraVencido(fila.vencido)}>{pesos(fila.vencido)}</td>
                    {RANGOS.map((r) => <td key={r} className={cifra(fila.rangos[r])}>{pesos(fila.rangos[r])}</td>)}
                    <td className="boton-fila-columna">
                      {titular && <BotonFila variante="ver" cuadrado title={fila.proveedor ? 'Ver proveedor' : 'Ver cliente'} to={`${t.detalle}/${titular.id}`} descripcion={porPagar ? 'Ver proveedor' : `Ver cuenta de ${titular.nombre}`} />}
                    </td>
                  </tr>
                )
              })}
              {data && data.data.length === 0 && (
                <tr><td colSpan={4 + RANGOS.length} className="vacio">
                  <VacioFiltros hayFiltros={activos > 0} sinFiltros="Nadie tiene saldo a esta fecha." onLimpiar={limpiar} />
                </td></tr>
              )}
              {data && data.data.length > 0 && totales && (
                <tr className="fila-total">
                  <td>{activos > 0 ? 'Totales de lo filtrado' : 'Totales'}</td>
                  <td className={cifra(totales.saldo)}>{pesos(totales.saldo)}</td>
                  <td className={cifraVencido(totales.vencido)}>{pesos(totales.vencido)}</td>
                  {RANGOS.map((r) => <td key={r} className={cifra(totales.rangos[r])}>{pesos(totales.rangos[r])}</td>)}
                  <td className="boton-fila-columna" />
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Paginacion pagina={data} onCambiar={irA} />
      </section>
    </div>
  )
}
