import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import { etiquetaCuenta, type MovimientoCaja } from '../../../api/tipos'
import { useAviso } from '../../../componentes/Avisos'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { leerNumero, pesos } from '../../../componentes/numeros'
import { useCuentasMasUsadas, useCuentasPago } from '../../../hooks/useCatalogos'
import ConfirmarEnFila from '../venta/ConfirmarEnFila'

const MOTIVO_ANULAR = 'Ingreso registrado por error'

/** Chips visibles: las 4 cuentas más usadas; el resto va en «Otras ▾». */
const CHIPS = 4

/**
 * RF-26 (S-157, provisional): barra de «Ingreso rápido» de la caja del día. SOLO cuentas que no son efectivo (el efectivo se cuenta
 * al cerrar el día). Monto (separador es-CO), chips de las 4 cuentas más usadas (la servidor las ordena por uso de los últimos 30
 * días; queda seleccionada la primera) y «Otras ▾» con el resto, nota opcional (máx. 120). Enter registra un «Ingreso de mostrador»,
 * conserva la cuenta, limpia el monto y devuelve el foco al monto; no suma a la meta. Debajo, los ingresos del día (incluidos los
 * antiguos en efectivo, que se conservan) con «Anular» en dos pasos en la misma fila.
 */
export function IngresoRapido({ movimientos, onCambio }: { movimientos: MovimientoCaja[]; onCambio: () => void }) {
  const qc = useQueryClient()
  const avisos = useAviso()
  const cuentas = useCuentasPago()
  const masUsadas = useCuentasMasUsadas()
  const monto = useRef<HTMLInputElement>(null)
  const [valor, setValor] = useState('')
  const [nota, setNota] = useState('')
  const [cuentaId, setCuentaId] = useState<number | null>(null)
  const [verOtras, setVerOtras] = useState(false)
  const [anulando, setAnulando] = useState<number | null>(null)

  // Solo cuentas activas que no son efectivo, en el orden de uso del servidor (sin datos, el servidor ya manda el orden fijo).
  const noEfectivo = (cuentas.data ?? []).filter((c) => c.tipo !== 'efectivo')
  const orden = masUsadas.data ?? []
  const lista = [...noEfectivo].sort((a, b) => {
    const i = orden.indexOf(a.id), j = orden.indexOf(b.id)
    return (i < 0 ? 999 : i) - (j < 0 ? 999 : j) || a.id - b.id
  })
  const chips = lista.slice(0, CHIPS)
  const otras = lista.slice(CHIPS)
  // Siempre hay exactamente una cuenta elegida: la que se tocó o, si no, la más usada.
  const cuenta = cuentaId !== null && lista.some((c) => c.id === cuentaId) ? cuentaId : (lista[0]?.id ?? null)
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
  const anular = useMutation({
    mutationFn: async (id: number) => (await api.post(`/caja/movimientos/${id}/anulaciones`, { motivo: MOTIVO_ANULAR })).data,
    onSuccess: () => { setAnulando(null); onCambio(); qc.invalidateQueries({ queryKey: ['caja'] }); avisos.mostrar('ok', 'Ingreso anulado.', undefined, 5000); setTimeout(() => monto.current?.focus(), 0) },
    onError: () => setAnulando(null),
  })

  const ocupado = registrar.isPending
  const enviar = (e: FormEvent) => { e.preventDefault(); if (listo && !ocupado) registrar.mutate() }
  const error = registrar.isError ? mensajeError(registrar.error) : anular.isError ? mensajeError(anular.error) : null
  const ingresos = useMemo(() => movimientos.filter((m) => m.grupo === 'ingreso_mostrador'), [movimientos])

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
            onChange={(e) => { setValor(e.target.value); registrar.reset() }}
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
      <small className="ayuda">Ventas por banco, datáfono, llaves o transferencia. El efectivo se cuenta al cerrar el día.</small>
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
