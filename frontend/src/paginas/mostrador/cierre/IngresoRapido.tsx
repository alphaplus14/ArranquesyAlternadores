import { useRef, useState, type KeyboardEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import { etiquetaCuenta } from '../../../api/tipos'
import { useAviso } from '../../../componentes/Avisos'
import BotonCancelar from '../../../componentes/BotonCancelar'
import CampoMoneda from '../../../componentes/CampoMoneda'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import { leerNumero, pesos } from '../../../componentes/numeros'
import { useCuentasMasUsadas, useCuentasPago } from '../../../hooks/useCatalogos'

/** Chips visibles: las 4 cuentas más usadas; el resto va en «Otras ▾». */
const CHIPS = 4
const AYUDA = 'Ventas por banco, datáfono, llaves o transferencia. El efectivo se cuenta al cerrar el día.'

/**
 * RF-26 (S-157, provisional): modal «Registrar ingreso» de la Caja. Vertical y angosta: Cuenta (chips), Monto con «$», Nota, resumen en
 * vivo y pie con «Registrar otro» a la izquierda y Cancelar / Registrar ingreso a la derecha. SOLO cuentas que no son efectivo (el
 * efectivo se cuenta al cerrar el día). Los chips son las 4 cuentas más usadas de los últimos 30 días (las ordena el servidor); queda
 * seleccionada la primera y siempre hay exactamente una. «Otras ▾» va justo después de los chips y muestra la elegida («✓ Nequi ▾»).
 * Con «Registrar otro» marcado, tras registrar limpia monto y nota, conserva la cuenta, enfoca Monto y avisa dentro de la modal;
 * sin marcar, registra y cierra. No suma a la meta. Anular un ingreso se hace desde Movimientos.
 */
export function IngresoRapido({ onCerrar, onCambio }: { onCerrar: () => void; onCambio: () => void }) {
  const qc = useQueryClient()
  const avisos = useAviso()
  const cuentas = useCuentasPago()
  const masUsadas = useCuentasMasUsadas()
  const monto = useRef<HTMLInputElement>(null)
  const chipsRef = useRef<Array<HTMLButtonElement | null>>([])
  const [valor, setValor] = useState('')
  const [nota, setNota] = useState('')
  const [cuentaId, setCuentaId] = useState<number | null>(null)
  const [verOtras, setVerOtras] = useState(false)
  const [otro, setOtro] = useState(false)
  const [registrado, setRegistrado] = useState<string | null>(null)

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
  const nombreCuenta = lista.find((c) => c.id === cuenta)?.nombre ?? 'la cuenta'
  const elegidaEnOtras = otras.find((c) => c.id === cuenta)
  const n = leerNumero(valor)
  const valorMalo = valor.trim() !== '' && (n === null || Number.isNaN(n) || n <= 0)
  const listo = n !== null && !Number.isNaN(n) && n > 0 && cuenta !== null

  const registrar = useMutation({
    mutationFn: async () => (await api.post('/caja/ingresos-mostrador', { valor: n, cuenta_pago_id: cuenta, nota: nota.trim() || null })).data,
    onSuccess: () => {
      const texto = `Registrado: ${pesos(n ?? 0)} en ${nombreCuenta}`
      onCambio()
      qc.invalidateQueries({ queryKey: ['caja'] })
      if (otro) {
        setValor('')
        setNota('')
        setRegistrado(texto)
        setTimeout(() => monto.current?.focus(), 0)
      } else {
        avisos.mostrar('ok', `${texto}.`, undefined, 5000)
        onCerrar()
      }
    },
  })

  const enviar = () => { if (listo && !registrar.isPending) registrar.mutate() }
  const error = registrar.isError ? mensajeError(registrar.error) : null
  const elegir = (id: number) => { setCuentaId(id); setVerOtras(false); setRegistrado(null) }
  // Flechas entre chips (el de «Otras» cuenta como último); Enter y espacio eligen por ser botones.
  const flechas = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const total = chipsRef.current.filter(Boolean).length
    const paso = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (paso === 0 || total === 0) return
    e.preventDefault()
    chipsRef.current[(i + paso + total) % total]?.focus()
  }

  return (
    <Dialogo
      titulo="Registrar ingreso"
      variante="ingresorapido"
      confirmarSalida={false}
      pendiente={registrar.isPending}
      onCerrar={onCerrar}
      onEnviar={enviar}
      pie={(
        <>
          <label className="pie-izquierda ingreso-otro">
            <input type="checkbox" checked={otro} onChange={(e) => setOtro(e.target.checked)} />
            <span>Registrar otro</span>
          </label>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!listo || registrar.isPending}>{registrar.isPending ? 'Registrando…' : 'Registrar ingreso'}</button>
        </>
      )}
    >
      <DialogoSeccion>
        <div className="ingreso-rapido-pila">
          <div className="ingreso-campo">
            <span className="etiqueta-campo" id="ingreso-cuenta-etiqueta">Cuenta</span>
            <div className="ingreso-rapido-cuentas" role="group" aria-labelledby="ingreso-cuenta-etiqueta">
              {chips.map((c, i) => (
                <button
                  key={c.id}
                  ref={(b) => { chipsRef.current[i] = b }}
                  type="button"
                  aria-pressed={c.id === cuenta}
                  className={c.id === cuenta ? 'chip-cuenta activa' : 'chip-cuenta'}
                  title={etiquetaCuenta(c)}
                  onClick={() => elegir(c.id)}
                  onKeyDown={(e) => flechas(e, i)}
                >{c.id === cuenta && <span className="chip-check" aria-hidden="true">✓</span>}<span className="chip-nombre">{c.nombre}</span></button>
              ))}
              {otras.length > 0 && (
                <div className="chip-otras">
                  <button
                    ref={(b) => { chipsRef.current[chips.length] = b }}
                    type="button"
                    className={elegidaEnOtras ? 'chip-cuenta activa' : 'chip-cuenta'}
                    aria-haspopup="listbox"
                    aria-expanded={verOtras}
                    aria-pressed={!!elegidaEnOtras}
                    onClick={() => setVerOtras((v) => !v)}
                    onKeyDown={(e) => { if (e.key === 'Escape' && verOtras) { e.stopPropagation(); setVerOtras(false) } else flechas(e, chips.length) }}
                  >{elegidaEnOtras && <span className="chip-check" aria-hidden="true">✓</span>}<span className="chip-nombre">{elegidaEnOtras?.nombre ?? 'Otras'}</span><span aria-hidden="true"> ▾</span></button>
                  {verOtras && (
                    <ul className="chip-otras-lista" role="listbox" aria-label="Otras cuentas">
                      {otras.map((c) => (
                        <li key={c.id} role="none">
                          <button type="button" role="option" aria-selected={c.id === cuenta} title={etiquetaCuenta(c)} onClick={() => elegir(c.id)}>{c.nombre}</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          <label className="ingreso-campo ingreso-rapido-monto">
            <span className="etiqueta-campo">Monto</span>
            <span className="ingreso-monto-caja">
              <span className="ingreso-monto-prefijo" aria-hidden="true">$</span>
              <CampoMoneda
                ref={monto}
                autoFocus
                autoComplete="off"
                placeholder="Ej: 85.000"
                value={valor}
                aria-invalid={valorMalo}
                onChange={(e) => { setValor(e.target.value); setRegistrado(null); registrar.reset() }}
              />
            </span>
          </label>

          <label className="ingreso-campo ingreso-rapido-nota">
            <span className="etiqueta-campo">Nota (opcional)</span>
            <input maxLength={120} value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>

          <small className="ayuda ingreso-resumen" aria-live="polite">
            {listo ? `Se registrará ${pesos(n ?? 0)} en ${nombreCuenta}` : AYUDA}
          </small>
          {valorMalo && <small className="ayuda error">El monto debe ser mayor que 0.</small>}
          {registrado && <div className="aviso exito ingreso-registrado" role="status">{registrado}</div>}
          {error && <div className="aviso error" role="alert">{error}</div>}
        </div>
      </DialogoSeccion>
    </Dialogo>
  )
}
