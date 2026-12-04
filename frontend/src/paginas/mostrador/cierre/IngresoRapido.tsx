import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import { etiquetaCuenta, type MovimientoCaja } from '../../../api/tipos'
import { useAviso } from '../../../componentes/Avisos'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { leerNumero, pesos } from '../../../componentes/numeros'
import { useCategoriasCaja, useCuentasPago } from '../../../hooks/useCatalogos'
import ConfirmarEnFila from '../venta/ConfirmarEnFila'

/** Los «otros ingresos» de un clic (suman a la meta): su categoría se busca por nombre; «Otro» usa OTROS. */
const OTROS = [
  { texto: 'Arreglo de arranque', categoria: 'Arreglo de arranque' },
  { texto: 'Revisión', categoria: 'Revisión de arranque' },
  { texto: 'Cablería', categoria: 'Cablería' },
  { texto: 'Otro', categoria: 'OTROS' },
] as const

const MOTIVO_ANULAR = 'Ingreso registrado por error'

/** Orden fijo de las cuentas «más usadas» (sin campo nuevo en la base: no se calcula por uso). Efectivo va siempre primero. */
const MAS_USADAS = ['Bancolombia', 'Caja Social', 'Datáfono', 'Llave Evelin']
const norm = (t: string) => t.trim().toLowerCase()

/**
 * RF-26 (S-157, provisional): barra de «Ingreso rápido» de la caja del día. Monto (separador es-CO), chips de cuenta
 * (Efectivo preseleccionado), nota opcional (máx. 120) y Enter registra un «Ingreso de mostrador» y devuelve el foco al
 * monto; no suma a la meta. Los botones de abajo registran un «otro ingreso» (arreglo, revisión, cablería u otro) con el
 * mismo monto y cuenta, y sí suman a la meta. Debajo, los ingresos del día con «Anular» en dos pasos en la misma fila.
 */
export function IngresoRapido({ fecha, movimientos, onCambio }: { fecha: string; movimientos: MovimientoCaja[]; onCambio: () => void }) {
  const qc = useQueryClient()
  const avisos = useAviso()
  const cuentas = useCuentasPago()
  const categorias = useCategoriasCaja()
  const monto = useRef<HTMLInputElement>(null)
  const [valor, setValor] = useState('')
  const [nota, setNota] = useState('')
  const [cuentaId, setCuentaId] = useState<number | null>(null)
  const [verOtras, setVerOtras] = useState(false)
  const [anulando, setAnulando] = useState<number | null>(null)

  const lista = cuentas.data ?? []
  // Chips: Efectivo + las 4 más usadas en una sola línea; el resto, en el desplegable «Otras».
  const efectivoCuenta = lista.find((c) => c.tipo === 'efectivo')
  const frecuentes = MAS_USADAS.map((n) => lista.find((c) => norm(c.nombre) === norm(n))).filter((c): c is NonNullable<typeof c> => !!c)
  const chips = [...(efectivoCuenta ? [efectivoCuenta] : []), ...frecuentes]
  const otras = lista.filter((c) => !chips.some((x) => x.id === c.id))
  const efectivo = lista.find((c) => c.tipo === 'efectivo')?.id ?? null
  const cuenta = cuentaId !== null && lista.some((c) => c.id === cuentaId) ? cuentaId : efectivo
  const n = leerNumero(valor)
  const valorMalo = valor.trim() !== '' && (n === null || Number.isNaN(n) || n <= 0)
  const listo = n !== null && !Number.isNaN(n) && n > 0 && cuenta !== null

  const terminar = (texto: string) => {
    setValor('')
    setNota('')
    onCambio()
    qc.invalidateQueries({ queryKey: ['caja'] })
    avisos.mostrar('ok', texto, undefined, 5000)
    setTimeout(() => monto.current?.focus(), 0)
  }
  const nombreCuenta = lista.find((c) => c.id === cuenta)?.nombre ?? 'la cuenta'

  const registrar = useMutation({
    mutationFn: async () => (await api.post('/caja/ingresos-mostrador', { valor: n, cuenta_pago_id: cuenta, nota: nota.trim() || null })).data,
    onSuccess: () => terminar(`Ingreso de ${pesos(n ?? 0)} registrado en ${nombreCuenta}.`),
  })
  const registrarOtro = useMutation({
    mutationFn: async (o: (typeof OTROS)[number]) => {
      const categoria = (categorias.data ?? []).find((c) => c.grupo === 'otro_ingreso' && c.nombre.toLowerCase() === o.categoria.toLowerCase())
      if (!categoria) throw new Error(`No existe la categoría «${o.categoria}»: pídale al administrador que la cree.`)
      return (await api.post('/caja/movimientos', {
        fecha, categoria_caja_id: categoria.id, concepto: nota.trim() || o.texto, valor: n, cuenta_pago_id: cuenta,
      })).data
    },
    onSuccess: (_d, o) => terminar(`${o.texto}: ${pesos(n ?? 0)} registrado en ${nombreCuenta}.`),
  })
  const anular = useMutation({
    mutationFn: async (id: number) => (await api.post(`/caja/movimientos/${id}/anulaciones`, { motivo: MOTIVO_ANULAR })).data,
    onSuccess: () => { setAnulando(null); onCambio(); qc.invalidateQueries({ queryKey: ['caja'] }); avisos.mostrar('ok', 'Ingreso anulado.', undefined, 5000); setTimeout(() => monto.current?.focus(), 0) },
    onError: () => setAnulando(null),
  })

  const ocupado = registrar.isPending || registrarOtro.isPending
  const enviar = (e: FormEvent) => { e.preventDefault(); if (listo && !ocupado) registrar.mutate() }
  const error = registrar.isError ? mensajeError(registrar.error) : registrarOtro.isError ? mensajeError(registrarOtro.error) : anular.isError ? mensajeError(anular.error) : null
  const ingresos = useMemo(() => movimientos.filter((m) => m.grupo === 'ingreso_mostrador' || m.grupo === 'otro_ingreso'), [movimientos])

  return (
    <section className="tarjeta-pagina ingreso-rapido" aria-label="Ingreso rápido">
      <form className="ingreso-rapido-form" onSubmit={enviar}>
        <label className="ingreso-rapido-monto">
          <span className="etiqueta-campo">Monto</span>
          <CampoMoneda
            ref={monto}
            autoFocus
            autoComplete="off"
            placeholder="Ej: 85.000"
            value={valor}
            aria-invalid={valorMalo}
            onChange={(e) => { setValor(e.target.value); registrar.reset(); registrarOtro.reset() }}
          />
        </label>
        <div className="ingreso-rapido-cuentas" role="radiogroup" aria-label="Cuenta">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={c.id === cuenta}
              className={c.id === cuenta ? 'chip-cuenta activa' : 'chip-cuenta'}
              title={etiquetaCuenta(c)}
              onClick={() => { setCuentaId(c.id); setVerOtras(false) }}
            >{c.nombre}</button>
          ))}
          {otras.length > 0 && (
            <div className="chip-otras">
              <button
                type="button"
                className={otras.some((c) => c.id === cuenta) ? 'chip-cuenta activa' : 'chip-cuenta'}
                aria-haspopup="listbox"
                aria-expanded={verOtras}
                onClick={() => setVerOtras((v) => !v)}
                onKeyDown={(e) => { if (e.key === 'Escape') setVerOtras(false) }}
              >{otras.find((c) => c.id === cuenta)?.nombre ?? 'Otras'} ▾</button>
              {verOtras && (
                <ul className="chip-otras-lista" role="listbox" aria-label="Otras cuentas">
                  {otras.map((c) => (
                    <li key={c.id} role="none">
                      <button type="button" role="option" aria-selected={c.id === cuenta} title={etiquetaCuenta(c)} onClick={() => { setCuentaId(c.id); setVerOtras(false) }}>{c.nombre}</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <label className="ingreso-rapido-nota">
          <span className="etiqueta-campo">Nota (opcional)</span>
          <input maxLength={120} value={nota} onChange={(e) => setNota(e.target.value)} />
        </label>
        <button type="submit" className="primario boton-44" disabled={!listo || ocupado}>{registrar.isPending ? 'Registrando…' : 'Registrar ingreso'}</button>
      </form>
      <div className="ingreso-rapido-otros" role="group" aria-label="Otros ingresos (suman a la meta)">
        <span className="ayuda">Otros ingresos (suman a la meta):</span>
        {OTROS.map((o) => (
          <button key={o.texto} type="button" className="secundario compacto" disabled={!listo || ocupado} onClick={() => registrarOtro.mutate(o)}>{o.texto}</button>
        ))}
      </div>
      {valorMalo && <small className="ayuda error">El monto debe ser mayor que 0.</small>}
      {error && <div className="aviso error" role="alert">{error}</div>}
      {ingresos.length > 0 && (
        <ul className="lista ingreso-rapido-lista" aria-label="Ingresos del día">
          {ingresos.map((m) => (
            <li key={m.id} className={m.anulacion ? 'anulado' : undefined}>
              <span className="ingreso-rapido-texto">
                <strong>{pesos(m.valor)}</strong> · {m.cuenta.nombre} · {m.grupo === 'ingreso_mostrador' ? (m.concepto === m.categoria.nombre ? 'Ingreso de mostrador' : m.concepto) : `${m.categoria.nombre}`}
                {m.anulacion && <small className="bloque">Anulado: {m.anulacion.motivo}</small>}
              </span>
              {!m.anulacion && (
                <ConfirmarEnFila
                  confirmando={anulando === m.id}
                  pendiente={anular.isPending}
                  nombre={`¿Anular el ingreso de ${pesos(m.valor)} en ${m.cuenta.nombre}?`}
                  pregunta={<>¿Anular?</>}
                  onCancelar={() => setAnulando(null)}
                  onConfirmar={() => anular.mutate(m.id)}
                  boton={<button type="button" className="secundario compacto" aria-label={`Anular el ingreso de ${pesos(m.valor)} en ${m.cuenta.nombre}`} onClick={() => setAnulando(m.id)}>Anular</button>}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
