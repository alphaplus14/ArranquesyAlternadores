import { useId, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import BotonFila from '../../componentes/BotonFila'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import ErrorCarga from '../../componentes/ErrorCarga'
import ColumnasComparadas from '../../componentes/graficos/ColumnasComparadas'
import LineasComparadas from '../../componentes/graficos/LineasComparadas'
import ProveedoresComparados from '../../componentes/graficos/ProveedoresComparados'
import LeyendaPeriodos from '../../componentes/graficos/LeyendaPeriodos'
import { useFiltrosUrl } from '../../hooks/useFiltrosUrl'
import { pesos } from '../../componentes/numeros'
import './comparativo.css'

/**
 * S-147 (RF-29, RF-30): «Comparativo» del contable. Solo lectura: todas las cifras, variaciones y series las calcula
 * el servidor (ComparativoService); aquí solo se muestran. Los controles viven en la URL.
 */

type EstadoVariacion = 'normal' | 'nuevo' | 'sin_base' | 'sin_datos'
export interface Variacion { absoluta: string | null; porcentaje: number | null; estado: EstadoVariacion }
export interface Valor { a: string; b: string | null; variacion: Variacion }
interface Periodo { mes: string; desde: string; hasta: string; dias: number; con_datos: boolean }
export interface Comparativo {
  periodos: { a: Periodo; b: Periodo; comparar: string; alcance: 'hasta_hoy' | 'mes_completo'; alcance_solicitado: string }
  compras: { total: Valor; documentos: Valor; contado: Valor; credito: Valor; proveedores: { nombre: string; a: string; b: string | null }[] }
  ventas: { total: Valor; contado: Valor; credito: Valor; ventas: Valor; acumulado: { dia: number; a: string | null; b: string | null }[] }
  /** S-149: del informe «Devoluciones» (mismo servicio); `tasa` en % con 1 decimal, null = sin ventas. */
  devoluciones: { valor: Valor; unidades: Valor; devoluciones: Valor; tasa: { a: number | null; b: number | null; puntos: number | null } }
  cartera: { recaudo: Valor; recaudo_sas: Valor; por_cobrar: Valor; vencida: Valor }
  proveedores: { pagado: Valor; por_pagar: Valor; vencido: Valor }
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const etiquetaMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`
const rango = (p: Periodo) => `${Number(p.desde.slice(8))}–${Number(p.hasta.slice(8))} ${MESES[Number(p.desde.slice(5, 7)) - 1]}`
const numero = (v: string | null) => (v === null ? 0 : Number(v))
const SIN_DATOS = 'Sin datos'
const porcentaje = (t: number | null) => (t === null ? '—' : `${t.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`)

const conSigno = (n: number) => `${n < 0 ? '−' : '+'}${pesos(Math.abs(n))}`

/** Pastilla de variación: flecha, signo y texto (no solo color); neutra, sin juzgar si subir es bueno o malo. */
export function TextoVariacion({ v }: { v: Variacion }) {
  if (v.estado === 'sin_datos') return <span className="variacion neutra">{SIN_DATOS}</span>
  if (v.estado === 'nuevo') return <span className="variacion neutra"><span aria-hidden="true">↑ </span>Nuevo · {conSigno(Number(v.absoluta ?? 0))}</span>
  if (v.estado === 'sin_base' || v.porcentaje === null) return <span className="variacion neutra">—</span>
  const sube = v.porcentaje > 0
  const igual = v.porcentaje === 0
  const pct = `${sube ? '+' : v.porcentaje < 0 ? '−' : ''}${Math.abs(v.porcentaje).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
  return (
    <span className="variacion neutra">
      <span aria-hidden="true">{igual ? '→ ' : sube ? '↑ ' : '↓ '}</span>
      {pct} <span className="variacion-dif">({conSigno(Number(v.absoluta ?? 0))})</span>
      <span className="solo-lector">{igual ? ' sin cambio' : sube ? ' más que el período de comparación' : ' menos que el período de comparación'}</span>
    </span>
  )
}

function Cifra({ titulo, valor, a, b, formato = pesos }: { titulo: string; valor: Valor; a: string; b: string; formato?: (n: string) => string }) {
  return (
    <div className="comp-cifra">
      <span className="comp-cifra-titulo">{titulo}</span>
      <span className="comp-cifra-a"><span className="comp-mes">{a}</span><strong>{formato(valor.a)}</strong></span>
      <span className="comp-cifra-b"><span className="comp-mes">{b}</span><span>{valor.b === null ? SIN_DATOS : formato(valor.b)}</span></span>
      <TextoVariacion v={valor.variacion} />
    </div>
  )
}

function Bloque({ titulo, informe, desde, hasta, resumen, children, tabla, a, b }: {
  titulo: string; informe: string; desde: string; hasta: string; resumen: string; children: ReactNode; tabla: { cabeza: string[]; filas: string[][] }; a: string; b: string
}) {
  const id = useId()
  const navegar = useNavigate()
  const [tablaVisible, setTablaVisible] = useState(false)
  const idTabla = `${id}-tabla`
  return (
    <section className="panel comp-bloque" aria-labelledby={id}>
      <div className="comp-bloque-cabeza">
        <h2 id={id}>{titulo}</h2>
        {/* Botón del sistema de botones de fila (S-78): misma ruta y período de siempre, sin subrayado de enlace. */}
        <BotonFila
          variante="abrir"
          etiqueta="Ver informe"
          descripcion={`Ver informe de ${titulo}`}
          onClick={() => navegar(`/contable/informes?informe=${informe}&desde=${desde}&hasta=${hasta}`)}
        />
      </div>
      <p className="solo-lector">{resumen}</p>
      <LeyendaPeriodos a={a} b={b} />
      <div className="comp-contenido">{children}</div>
      {/* Botón estándar (BotonFila): plegar y desplegar la tabla equivalente del gráfico. */}
      <div className="comp-tabla-accion">
        <BotonFila
          variante="tabla"
          etiqueta={tablaVisible ? 'Ocultar tabla' : 'Ver datos en tabla'}
          descripcion={`${tablaVisible ? 'Ocultar' : 'Ver'} la tabla de datos de ${titulo}`}
          expandido={tablaVisible}
          controla={idTabla}
          onClick={() => setTablaVisible((v) => !v)}
        />
      </div>
      <div className="comp-tabla" id={idTabla} hidden={!tablaVisible} role="region" aria-label={`Datos de ${titulo}`} tabIndex={0}>
        <table>
          <caption className="solo-lector">{titulo}: datos del gráfico</caption>
          <thead><tr>{tabla.cabeza.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{tabla.filas.map((f, i) => <tr key={i}>{f.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j} className="col-numero">{c}</td>))}</tr>)}</tbody>
        </table>
      </div>
    </section>
  )
}

/** Columnas A contra B de una métrica (cada período con su rótulo y su valor escrito). */
function ParejaColumnas({ valor, a, b, nombre }: { valor: Valor; a: string; b: string; nombre: string }) {
  const textoB = valor.b === null ? SIN_DATOS : pesos(valor.b)
  return (
    <ColumnasComparadas
      a={{ etiqueta: a, valor: numero(valor.a) }}
      b={{ etiqueta: b, valor: numero(valor.b), sinDatos: valor.b === null }}
      nombre={nombre}
      resumen={`${nombre}: ${a} ${pesos(valor.a)}; ${b} ${textoB}`}
    />
  )
}

/** El servidor ya entrega los 5 mayores y «Otros»; si llegara la lista completa, se limita igual: 5 y el resto sumado en «Otros». */
function limitarProveedores(lista: Comparativo['compras']['proveedores']) {
  const normal = lista.filter((p) => p.nombre !== 'Otros')
  const otros = [...normal.slice(5), ...lista.filter((p) => p.nombre === 'Otros')]
  const filas = normal.slice(0, 5).map((p) => ({ nombre: p.nombre, a: numero(p.a), b: p.b === null ? null : numero(p.b) }))
  if (otros.length > 0) {
    filas.push({ nombre: 'Otros', a: otros.reduce((s, p) => s + numero(p.a), 0), b: otros.some((p) => p.b === null) ? null : otros.reduce((s, p) => s + numero(p.b), 0) })
  }
  return filas
}

function Esqueleto() {
  return (
    <div className="comp-esqueleto" aria-busy="true" aria-live="polite">
      <span className="solo-lector">Cargando el comparativo…</span>
      {[0, 1, 2, 3].map((i) => <div key={i} className="comp-esqueleto-caja" />)}
    </div>
  )
}

const POR_DEFECTO = { periodo: '', comparar: 'mes_anterior', mes_b: '', alcance: '' }

export default function ComparativoContable() {
  const { filtros, fijar } = useFiltrosUrl(POR_DEFECTO)
  const parametros = {
    periodo: filtros.periodo || undefined,
    comparar: filtros.comparar === 'mes' ? (filtros.mes_b || undefined) : filtros.comparar,
    alcance: filtros.alcance || undefined,
  }
  const consulta = useQuery({
    queryKey: ['comparativo', parametros],
    queryFn: async () => (await api.get<Comparativo>('/contable/comparativo', { params: parametros })).data,
    placeholderData: (previo) => previo,
    enabled: filtros.comparar !== 'mes' || filtros.mes_b !== '',
  })
  const d = consulta.data
  const mesA = d ? etiquetaMes(d.periodos.a.mes) : ''
  const mesB = d ? etiquetaMes(d.periodos.b.mes) : ''
  const anioA = mesA.slice(-4)
  const anioB = mesB.slice(-4)

  return (
    <div className="pila comparativo">
      <div className="pagina-encabezado">
        <h1>Comparativo</h1>
        <p>Compara dos meses en compras, ventas, cartera y proveedores. Solo en pantalla.</p>
      </div>

      <div className="panel comp-controles">
        <label>Período
          <input type="month" max={new Date().toISOString().slice(0, 7)} value={filtros.periodo || d?.periodos.a.mes || ''} onChange={(e) => fijar({ periodo: e.target.value })} />
        </label>
        <label>Comparar con
          <select value={filtros.comparar} onChange={(e) => fijar({ comparar: e.target.value })}>
            <option value="mes_anterior">Mes anterior</option>
            <option value="anio_anterior">Mismo mes del año anterior</option>
            <option value="mes">Elegir mes</option>
          </select>
        </label>
        {filtros.comparar === 'mes' && (
          <label>Mes de comparación
            <input type="month" max={new Date().toISOString().slice(0, 7)} value={filtros.mes_b} onChange={(e) => fijar({ mes_b: e.target.value })} />
          </label>
        )}
        <label>Alcance
          <select value={filtros.alcance} onChange={(e) => fijar({ alcance: e.target.value })}>
            <option value="">Automático</option>
            <option value="hasta_hoy">Hasta la misma fecha</option>
            <option value="mes_completo">Mes completo</option>
          </select>
        </label>
      </div>
      {d && (
        <p className="ayuda comp-ayuda" role="status">
          {[
            `Comparando ${rango(d.periodos.a)}${anioA === anioB ? '' : ` ${anioA}`} contra ${rango(d.periodos.b)}${anioA === anioB ? '' : ` ${anioB}`}`,
            d.periodos.alcance_solicitado === 'hasta_hoy' && d.periodos.alcance === 'mes_completo' ? ' (un mes cerrado se compara completo)' : '',
          ].join('')}.
          {!d.periodos.b.con_datos && ` ${mesB}: ${SIN_DATOS.toLowerCase()} (es anterior al primer registro del sistema).`}
        </p>
      )}

      {consulta.isError && <ErrorCarga onReintentar={() => consulta.refetch()} />}
      {consulta.isPending && consulta.fetchStatus !== 'idle' && <Esqueleto />}
      {d && !d.periodos.a.con_datos && !d.periodos.b.con_datos && <p className="vacio" role="status">Sin datos para este período.</p>}

      {d && (d.periodos.a.con_datos || d.periodos.b.con_datos) && (
        <>
          <h2 className="solo-lector">Resumen</h2>
          <div className="comp-resumen">
            <Cifra titulo="Compras" valor={d.compras.total} a={mesA} b={mesB} />
            <Cifra titulo="Ventas" valor={d.ventas.total} a={mesA} b={mesB} />
            <Cifra titulo="Recaudo de cartera" valor={d.cartera.recaudo} a={mesA} b={mesB} />
            <Cifra titulo="Pagado a proveedores" valor={d.proveedores.pagado} a={mesA} b={mesB} />
          </div>

          <div className="comp-bloques">
            <Bloque a={mesA} b={mesB} titulo="Compras" informe="compras" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
              resumen={`Compras: ${mesA} ${pesos(d.compras.total.a)}, ${mesB} ${d.compras.total.b === null ? SIN_DATOS : pesos(d.compras.total.b)}.`}
              tabla={{ cabeza: ['Concepto', mesA, mesB], filas: [
                ['Total comprado', pesos(d.compras.total.a), d.compras.total.b === null ? SIN_DATOS : pesos(d.compras.total.b)],
                ['Documentos', d.compras.documentos.a, d.compras.documentos.b ?? SIN_DATOS],
                ['De contado', pesos(d.compras.contado.a), d.compras.contado.b === null ? SIN_DATOS : pesos(d.compras.contado.b)],
                ['A crédito', pesos(d.compras.credito.a), d.compras.credito.b === null ? SIN_DATOS : pesos(d.compras.credito.b)],
                ...d.compras.proveedores.map((p) => [p.nombre, pesos(p.a), p.b === null ? SIN_DATOS : pesos(p.b)]),
              ] }}>
              <div className="comp-cifras">
                <Cifra titulo="Total comprado" valor={d.compras.total} a={mesA} b={mesB} />
                <Cifra titulo="Documentos" valor={d.compras.documentos} a={mesA} b={mesB} formato={(n) => n} />
                <Cifra titulo="De contado" valor={d.compras.contado} a={mesA} b={mesB} />
                <Cifra titulo="A crédito" valor={d.compras.credito} a={mesA} b={mesB} />
              </div>
              <ParejaColumnas valor={d.compras.total} a={mesA} b={mesB} nombre="Compras" />
              <div className="comp-seccion">
                <h3>Por proveedor</h3>
                <ProveedoresComparados
                  a={mesA} b={mesB}
                  resumen="Compras por proveedor, los 5 mayores y otros"
                  filas={limitarProveedores(d.compras.proveedores)}
                />
              </div>
            </Bloque>

            <Bloque a={mesA} b={mesB} titulo="Ventas" informe="ventas-credito" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
              resumen={`Ventas: ${mesA} ${pesos(d.ventas.total.a)}, ${mesB} ${d.ventas.total.b === null ? SIN_DATOS : pesos(d.ventas.total.b)}.`}
              tabla={{ cabeza: ['Día', mesA, mesB], filas: d.ventas.acumulado.map((p) => [`Día ${p.dia}`, p.a === null ? '—' : pesos(p.a), p.b === null ? (d.periodos.b.con_datos ? '—' : SIN_DATOS) : pesos(p.b)]) }}>
              <div className="comp-cifras">
                <Cifra titulo="Total vendido (con IVA)" valor={d.ventas.total} a={mesA} b={mesB} />
                <Cifra titulo="De contado" valor={d.ventas.contado} a={mesA} b={mesB} />
                <Cifra titulo="A crédito" valor={d.ventas.credito} a={mesA} b={mesB} />
                <Cifra titulo="Ventas cerradas" valor={d.ventas.ventas} a={mesA} b={mesB} formato={(n) => n} />
              </div>
              <p className="ayuda">Ventas netas: ya restan las devoluciones de ventas cerradas (con IVA).</p>
              <ParejaColumnas valor={d.ventas.total} a={mesA} b={mesB} nombre="Ventas" />
              <div className="comp-seccion">
              <h3>Acumulado por día</h3>
              <LineasComparadas
                a={mesA} b={mesB} nombre="Ventas acumuladas"
                puntos={d.ventas.acumulado.map((p) => ({ dia: p.dia, a: p.a === null ? null : numero(p.a), b: p.b === null ? null : numero(p.b) }))}
                resumen={`Ventas acumuladas por día: ${mesA} ${pesos(d.ventas.total.a)}; ${mesB} ${d.ventas.total.b === null ? SIN_DATOS : pesos(d.ventas.total.b)}`}
              />
              </div>
            </Bloque>

            <Bloque a={mesA} b={mesB} titulo="Cartera" informe="recaudo-cartera" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
              resumen={`Recaudo de cartera: ${mesA} ${pesos(d.cartera.recaudo.a)}, ${mesB} ${d.cartera.recaudo.b === null ? SIN_DATOS : pesos(d.cartera.recaudo.b)}.`}
              tabla={{ cabeza: ['Concepto', mesA, mesB], filas: [
                ['Recaudo de cartera (abonos)', pesos(d.cartera.recaudo.a), d.cartera.recaudo.b === null ? SIN_DATOS : pesos(d.cartera.recaudo.b)],
                ['Recaudo SAS (anotación)', pesos(d.cartera.recaudo_sas.a), d.cartera.recaudo_sas.b === null ? SIN_DATOS : pesos(d.cartera.recaudo_sas.b)],
                ['Cartera por cobrar al cierre', pesos(d.cartera.por_cobrar.a), d.cartera.por_cobrar.b === null ? SIN_DATOS : pesos(d.cartera.por_cobrar.b)],
                ['Cartera vencida al cierre', pesos(d.cartera.vencida.a), d.cartera.vencida.b === null ? SIN_DATOS : pesos(d.cartera.vencida.b)],
              ] }}>
              <div className="comp-cifras">
                <Cifra titulo="Recaudo (abonos)" valor={d.cartera.recaudo} a={mesA} b={mesB} />
                <Cifra titulo="Recaudo SAS (anotación)" valor={d.cartera.recaudo_sas} a={mesA} b={mesB} />
                <Cifra titulo="Por cobrar al cierre" valor={d.cartera.por_cobrar} a={mesA} b={mesB} />
                <Cifra titulo="Vencida al cierre" valor={d.cartera.vencida} a={mesA} b={mesB} />
              </div>
              <ParejaColumnas valor={d.cartera.recaudo} a={mesA} b={mesB} nombre="Recaudo de cartera" />
              <ParejaColumnas valor={d.cartera.por_cobrar} a={mesA} b={mesB} nombre="Cartera por cobrar al cierre" />
            </Bloque>

            <Bloque a={mesA} b={mesB} titulo="Proveedores" informe="pagos-proveedores" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
              resumen={`Pagado a proveedores: ${mesA} ${pesos(d.proveedores.pagado.a)}, ${mesB} ${d.proveedores.pagado.b === null ? SIN_DATOS : pesos(d.proveedores.pagado.b)}.`}
              tabla={{ cabeza: ['Concepto', mesA, mesB], filas: [
                ['Pagado a proveedores', pesos(d.proveedores.pagado.a), d.proveedores.pagado.b === null ? SIN_DATOS : pesos(d.proveedores.pagado.b)],
                ['Por pagar al cierre', pesos(d.proveedores.por_pagar.a), d.proveedores.por_pagar.b === null ? SIN_DATOS : pesos(d.proveedores.por_pagar.b)],
                ['Vencido al cierre', pesos(d.proveedores.vencido.a), d.proveedores.vencido.b === null ? SIN_DATOS : pesos(d.proveedores.vencido.b)],
              ] }}>
              <div className="comp-cifras">
                <Cifra titulo="Pagado" valor={d.proveedores.pagado} a={mesA} b={mesB} />
                <Cifra titulo="Por pagar al cierre" valor={d.proveedores.por_pagar} a={mesA} b={mesB} />
                <Cifra titulo="Vencido al cierre" valor={d.proveedores.vencido} a={mesA} b={mesB} />
              </div>
              <ParejaColumnas valor={d.proveedores.pagado} a={mesA} b={mesB} nombre="Pagado a proveedores" />
              <ParejaColumnas valor={d.proveedores.por_pagar} a={mesA} b={mesB} nombre="Cuentas por pagar al cierre" />
            </Bloque>

            <Bloque a={mesA} b={mesB} titulo="Devoluciones" informe="devoluciones" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
              resumen={`Devoluciones: ${mesA} ${pesos(d.devoluciones.valor.a)}, tasa ${porcentaje(d.devoluciones.tasa.a)}; ${mesB} ${d.devoluciones.valor.b === null ? SIN_DATOS : pesos(d.devoluciones.valor.b)}, tasa ${d.devoluciones.tasa.b === null ? '—' : porcentaje(d.devoluciones.tasa.b)}.`}
              tabla={{ cabeza: ['Concepto', mesA, mesB], filas: [
                ['Valor devuelto (con IVA)', pesos(d.devoluciones.valor.a), d.devoluciones.valor.b === null ? SIN_DATOS : pesos(d.devoluciones.valor.b)],
                ['Unidades devueltas', d.devoluciones.unidades.a, d.devoluciones.unidades.b ?? SIN_DATOS],
                ['Devoluciones', d.devoluciones.devoluciones.a, d.devoluciones.devoluciones.b ?? SIN_DATOS],
                ['Tasa de devolución', porcentaje(d.devoluciones.tasa.a), d.periodos.b.con_datos ? porcentaje(d.devoluciones.tasa.b) : SIN_DATOS],
              ] }}>
              <div className="comp-cifras">
                <Cifra titulo="Valor devuelto" valor={d.devoluciones.valor} a={mesA} b={mesB} />
                <Cifra titulo="Unidades" valor={d.devoluciones.unidades} a={mesA} b={mesB} formato={(n) => n} />
                <div className="comp-cifra">
                  <span className="comp-cifra-titulo">Tasa de devolución</span>
                  <span className="comp-cifra-a"><span className="comp-mes">{mesA}</span><strong>{porcentaje(d.devoluciones.tasa.a)}</strong></span>
                  <span className="comp-cifra-b"><span className="comp-mes">{mesB}</span><span>{d.devoluciones.tasa.b === null ? (d.periodos.b.con_datos ? '—' : SIN_DATOS) : porcentaje(d.devoluciones.tasa.b)}</span></span>
                  {d.devoluciones.tasa.puntos !== null && <span className="variacion neutra">{d.devoluciones.tasa.puntos > 0 ? '↑ +' : d.devoluciones.tasa.puntos < 0 ? '↓ −' : '→ '}{Math.abs(d.devoluciones.tasa.puntos).toLocaleString('es-CO', { minimumFractionDigits: 1 })} puntos</span>}
                </div>
              </div>
              <ParejaColumnas valor={d.devoluciones.valor} a={mesA} b={mesB} nombre="Valor devuelto" />
              <p className="ayuda">Tasa = valor devuelto ÷ valor vendido (bruto) del mismo período.</p>
            </Bloque>
          </div>
        </>
      )}
    </div>
  )
}
