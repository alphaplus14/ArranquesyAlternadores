import BotonFila from '../../componentes/BotonFila'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api/cliente'
import type { Auditoria as TAuditoria, Pagina } from '../../api/tipos'
import { useListaPaginada } from '../../hooks/useListaPaginada'
import ErrorCarga from '../../componentes/ErrorCarga'
import Dialogo, { DialogoSeccion } from '../../componentes/Dialogo'
import Icono from '../../componentes/Icono'
import Medida from '../../componentes/Medida'
import Resumen from '../../componentes/Resumen'
import Paginacion from '../../componentes/Paginacion'
import { formatearFechaHora } from '../../utilidades/fechas'
import { camposDeFoto, etiquetaCampo, formatearValor, leerFoto, resumenFoto, type NombresAuditoria } from './auditoriaCampos'
import { TituloOculto } from '../../componentes/TituloOculto'

/** La página plana de Laravel más los nombres de apoyo (ids → nombre) que resuelve el endpoint. */
type PaginaAuditoria = Pagina<TAuditoria> & { nombres?: NombresAuditoria }

const TABLAS_AUDITORIA = [
  { valor: 'referencias', etiqueta: 'Referencias', detalle: 'Catálogo de productos' },
  { valor: 'codigos_universales', etiqueta: 'Códigos universales', detalle: 'Códigos de unificación' },
  { valor: 'proveedores', etiqueta: 'Proveedores', detalle: 'Catálogo de proveedores' },
  { valor: 'categorias', etiqueta: 'Categorías', detalle: 'Tipos de repuesto' },
  { valor: 'clientes', etiqueta: 'Clientes', detalle: 'Datos de clientes' },
  { valor: 'ingresos', etiqueta: 'Ingresos', detalle: 'Facturas y remisiones' },
  { valor: 'ingreso_items', etiqueta: 'Ítems de ingreso', detalle: 'Ítems de compras' },
  { valor: 'users', etiqueta: 'Usuarios', detalle: 'Accesos del sistema' },
  { valor: 'venta_items', etiqueta: 'Ítems de venta', detalle: 'Precios en ventas a crédito' },
  { valor: 'configuraciones', etiqueta: 'Configuración', detalle: 'Stock mínimo general, base de caja y otros valores' },
] as const

/** RF-11: valor anterior, valor nuevo, usuario y fecha de cada edición. */
export default function Auditoria() {
  const [params, setParams] = useSearchParams()
  const tabla = params.get('tabla') ?? ''
  const registroId = params.get('registro_id') ?? ''

  const { filas, resultado, info, irA, error, reintentar } = useListaPaginada<TAuditoria>({
    clave: ['auditoria', tabla, registroId],
    filtros: [tabla, registroId],
    porPagina: { defecto: 50 }, // S-70
    traer: async (pagina, porPagina) => (await api.get<PaginaAuditoria>('/auditoria', {
      params: { tabla: tabla || undefined, registro_id: registroId || undefined, page: pagina, por_pagina: porPagina },
    })).data,
  })

  const filtrar = (cambios: Record<string, string>) => {
    const p = { tabla, registro_id: registroId, ...cambios }
    setParams(Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '')))
  }

  const nombres = (resultado as PaginaAuditoria | undefined)?.nombres ?? {}

  const etiquetaTabla = TABLAS_AUDITORIA.find((t) => t.valor === tabla)?.etiqueta ?? 'Todas las tablas'

  return (
    <div className="pila pagina-tabla-fija">
      <TituloOculto>Auditoría</TituloOculto>
      <Resumen
        clave="auditoria-resumen"
        compacto={(
          <>
            <span><strong>{info ? info.total.toLocaleString('es-CO') : '—'}</strong> ediciones</span>
            <span>Pág. <strong>{info ? `${info.actual}/${info.ultima}` : '—'}</strong></span>
            <span>Tabla <strong>{tabla ? etiquetaTabla : 'Todas'}</strong></span>
            <span>Registro <strong>{registroId || '—'}</strong></span>
          </>
        )}
      >
        <Medida etiqueta="Ediciones" valor={info ? info.total.toLocaleString('es-CO') : '—'} tono="azul" icono="auditoria" />
        <Medida etiqueta="Página" valor={info ? `${info.actual} / ${info.ultima}` : '—'} tono="amarillo" icono="catalogo" />
        <Medida etiqueta="Tabla" valor={tabla ? etiquetaTabla : 'Todas'} tono="verde" icono="caja" codigo={!!tabla} />
        <Medida etiqueta="Registro" valor={registroId || '—'} tono="rojo" icono="buscar" />
      </Resumen>
      <section className="tarjeta-pagina tarjeta-tabla">
        <div className="fila-titulo">
          <h2>Historial</h2>
          <div className="acciones">
            <FiltroTabla
              valor={tabla}
              onCambio={(t) => filtrar({ tabla: t, registro_id: '' })}
            />
            <label className="busca">
              <Icono nombre="buscar" />
              <input
                aria-label="Id del registro"
                placeholder="Id del registro"
                disabled={!tabla}
                value={registroId}
                onChange={(e) => filtrar({ registro_id: e.target.value })}
              />
            </label>
          </div>
        </div>
      {error && <ErrorCarga onReintentar={reintentar} />}
      {/* Scroll horizontal propio: la página nunca se desborda. En < 768 px, cada fila es una tarjeta. */}
      <div className="tabla-viva llena tabla-auditoria-scroll" role="region" aria-label="Historial de ediciones (desplazable)" tabIndex={0}>
        <table className="tabla-auditoria">
          <colgroup>
            <col className="col-fecha" /><col className="col-usuario" /><col className="col-tabla" />
            <col className="col-registro" /><col className="col-campo" /><col /><col />
          </colgroup>
          <thead><tr><th>Fecha</th><th>Usuario</th><th>Tabla</th><th>Registro</th><th>Campo</th><th>Antes</th><th>Después</th></tr></thead>
          <tbody>
            {filas.map((a) => (
              <tr key={a.id}>
                <td data-etiqueta="Fecha" className="celda-fecha">{formatearFechaHora(a.created_at)}</td>
                <td data-etiqueta="Usuario">{a.usuario?.name ?? 'sistema'}</td>
                <td data-etiqueta="Tabla" className="celda-codigo">{a.tabla}</td>
                <td data-etiqueta="Registro" className="celda-codigo">{a.registro_id}</td>
                <td data-etiqueta="Campo"><CampoAuditado fila={a} /></td>
                <td data-etiqueta="Antes" className="antes valor-auditoria"><ValorAuditado fila={a} valor={a.valor_anterior} nombres={nombres} /></td>
                <td data-etiqueta="Después" className="despues valor-auditoria"><ValorAuditado fila={a} valor={a.valor_nuevo} nombres={nombres} /></td>
              </tr>
            ))}
            {resultado && filas.length === 0 && <tr><td colSpan={7} className="vacio">Sin ediciones registradas.</td></tr>}
          </tbody>
        </table>
      </div>
      <Paginacion pagina={resultado} onCambiar={irA} />
    </section>
    </div>
  )
}

/**
 * Campo "*": la fila guarda la foto completa del registro. Con solo valor nuevo es una creación;
 * con solo valor anterior, un borrado (Auditable). Otro campo, con su nombre legible.
 */
function CampoAuditado({ fila }: { fila: TAuditoria }) {
  if (fila.campo !== '*') return <span title={fila.campo}>{etiquetaCampo(fila.campo)}</span>
  const tipo = fila.valor_anterior === null && fila.valor_nuevo !== null ? 'Creación'
    : fila.valor_nuevo === null && fila.valor_anterior !== null ? 'Eliminación'
      : null
  return tipo ? <span className="chip auditoria-chip">{tipo}</span> : <span>*</span>
}

/** Antes o después: formateado; si es la foto JSON de "*", resumen y "Ver detalle". Vacío = nada. */
function ValorAuditado({ fila, valor, nombres }: { fila: TAuditoria; valor: string | null; nombres: NombresAuditoria }) {
  const [abierto, setAbierto] = useState(false)
  const id = useId()
  if (valor === null) return null
  if (fila.campo !== '*') {
    // Texto largo: máximo 3 líneas y el valor completo en el tooltip.
    const texto = formatearValor(fila.tabla, fila.campo, valor, nombres)
    return <span className="texto-acotado" title={texto.length > 60 ? texto : undefined}>{texto}</span>
  }

  const foto = leerFoto(valor)
  if (!foto) return <>{valor}</>
  return (
    <span className="auditoria-foto">
      <span className="auditoria-resumen">{resumenFoto(fila.tabla, foto, nombres)}</span>
      <BotonFila
        variante="ver"
        compacto
        etiqueta={abierto ? 'Ocultar detalle' : 'Ver detalle'}
        descripcion={abierto ? 'Ocultar detalle' : 'Ver detalle'}
        expandido={abierto}
        controla={id}
        onClick={() => setAbierto((v) => !v)}
      />
      {abierto && (
        <dl id={id} className="auditoria-detalle">
          {camposDeFoto(fila.tabla, foto, nombres).map((c) => (
            <div key={c.campo}><dt title={c.campo}>{c.etiqueta}:</dt> <dd>{c.valor}</dd></div>
          ))}
        </dl>
      )}
    </span>
  )
}

function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')
}

function inicialDe(texto: string) {
  const letra = texto.trim().charAt(0)
  return letra ? letra.toLocaleUpperCase('es') : '?'
}

function FiltroTabla({ valor, onCambio }: { valor: string; onCambio: (tabla: string) => void }) {
  const [abierto, setAbierto] = useState(false)
  const botonRef = useRef<HTMLButtonElement>(null)
  const yaAbrio = useRef(false)
  const elegida = TABLAS_AUDITORIA.find((t) => t.valor === valor)
  const cerrar = useCallback(() => setAbierto(false), [])
  const elegir = useCallback((tabla: string) => {
    onCambio(tabla)
    setAbierto(false)
  }, [onCambio])

  useEffect(() => {
    if (abierto) yaAbrio.current = true
    else if (yaAbrio.current) botonRef.current?.focus()
  }, [abierto])

  const etiqueta = elegida?.etiqueta ?? 'Todas las tablas'

  return (
    <>
      <button
        ref={botonRef}
        type="button"
        className={valor ? 'filtro-proveedor activo' : 'filtro-proveedor'}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label={elegida ? `Tabla: ${elegida.etiqueta}. Cambiar filtro` : 'Filtrar por tabla'}
        title={etiqueta}
        onClick={() => setAbierto(true)}
      >
        <span className="filtro-proveedor-texto">{etiqueta}</span>
        <span className="filtro-proveedor-chevron"><Icono nombre="chevron" /></span>
      </button>
      {abierto && (
        <DialogoTablas
          valor={valor}
          onElegir={elegir}
          onCerrar={cerrar}
        />
      )}
    </>
  )
}

function DialogoTablas({
  valor,
  onElegir,
  onCerrar,
}: {
  valor: string
  onElegir: (tabla: string) => void
  onCerrar: () => void
}) {
  const [q, setQ] = useState('')
  const partes = normalizar(q.trim()).split(/\s+/).filter(Boolean)
  const visibles = TABLAS_AUDITORIA.filter((t) => {
    const texto = normalizar(`${t.etiqueta} ${t.valor} ${t.detalle}`)
    return partes.every((parte) => texto.includes(parte))
  })
  const elegidoRef = useRef<HTMLButtonElement>(null)
  const listaRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const fila = elegidoRef.current
    const lista = listaRef.current
    if (fila && lista) {
      const delta = fila.getBoundingClientRect().top - lista.getBoundingClientRect().top
      lista.scrollTop += delta - 64
    }
  }, [])

  const subtitulo = partes.length > 0
    ? `${visibles.length} ${visibles.length === 1 ? 'coincidencia' : 'coincidencias'}`
    : `${TABLAS_AUDITORIA.length} tablas con auditoría`

  return (
    <Dialogo
      titulo="Filtrar por tabla"
      descripcion={subtitulo}
      marca={<Icono nombre="auditoria" />}
      variante="proveedor"
      confirmarSalida={false}
      onCerrar={onCerrar}
    >
        <DialogoSeccion modo="selector">
          <label className="busca selector-busca">
            <Icono nombre="buscar" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar tabla"
              aria-label="Buscar tabla"
              autoComplete="off"
            />
          </label>

          <div className="selector-lista" ref={listaRef}>
            <button
              type="button"
              className={valor === '' ? 'selector-opcion fijo elegido' : 'selector-opcion fijo'}
              aria-current={valor === '' ? 'true' : undefined}
              onClick={() => onElegir('')}
            >
              <span className="selector-avatar" aria-hidden><Icono nombre="catalogo" /></span>
              <span className="selector-texto">
                <strong>Todas las tablas</strong>
                <small>Sin filtrar el historial</small>
              </span>
              {valor === '' && <MarcaElegido />}
            </button>
            <ul>
              {visibles.map((t) => {
                const activo = t.valor === valor
                return (
                  <li key={t.valor}>
                    <button
                      ref={activo ? elegidoRef : undefined}
                      type="button"
                      className={activo ? 'selector-opcion elegido' : 'selector-opcion'}
                      aria-current={activo ? 'true' : undefined}
                      onClick={() => onElegir(t.valor)}
                    >
                      <span className="selector-avatar" aria-hidden>{inicialDe(t.etiqueta)}</span>
                      <span className="selector-texto">
                        <strong>{t.etiqueta}</strong>
                        <small>{t.detalle} · {t.valor}</small>
                      </span>
                      {activo && <MarcaElegido />}
                    </button>
                  </li>
                )
              })}
              {visibles.length === 0 && (
                <li className="selector-estado">Ninguna tabla coincide con «{q.trim()}».</li>
              )}
            </ul>
          </div>
        </DialogoSeccion>
    </Dialogo>
  )
}

function MarcaElegido() {
  return (
    <svg className="selector-marca" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.2 4.2L19 7.5" />
    </svg>
  )
}