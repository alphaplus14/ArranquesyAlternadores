import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import { useAuth } from '../../../auth/AuthProvider'
import { etiquetaCuenta } from '../../../api/tipos'
import { useAviso } from '../../../componentes/Avisos'
import BotonCancelar from '../../../componentes/BotonCancelar'
import CampoMoneda from '../../../componentes/CampoMoneda'
import ControlSegmentado from '../../../componentes/ControlSegmentado'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import { leerNumero, pesos } from '../../../componentes/numeros'
import { useCuentasMasUsadas, useCuentasPago } from '../../../hooks/useCatalogos'

/** Chips visibles: las 4 cuentas más usadas; el resto va en «Otras ▾». */
const CHIPS = 4
const ALTO_MENU = 240
const AVISO_MS = 3000
type Segmento = 'cuenta' | 'externo'
const SEGMENTOS: Array<{ valor: Segmento; texto: string }> = [
  { valor: 'cuenta', texto: 'Por cuenta' },
  { valor: 'externo', texto: 'Ingreso externo' },
]
const AYUDA = 'Ventas por banco, datáfono, llaves o transferencia. El efectivo se cuenta al cerrar el día.'

/** «Registrar otro» recuerda la última elección de cada usuario (localStorage, con try/catch: sin almacenamiento arranca desmarcado). */
const claveOtro = (usuarioId?: number) => `caja.registrar-otro.${usuarioId ?? 'anon'}`
function leerOtro(usuarioId?: number): boolean {
  try { return window.localStorage.getItem(claveOtro(usuarioId)) === '1' } catch { return false }
}
function guardarOtro(usuarioId: number | undefined, valor: boolean) {
  try { window.localStorage.setItem(claveOtro(usuarioId), valor ? '1' : '0') } catch { /* sin almacenamiento: no se recuerda */ }
}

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
  const { usuario } = useAuth()
  const cuentas = useCuentasPago()
  const masUsadas = useCuentasMasUsadas()
  const monto = useRef<HTMLInputElement>(null)
  const chipsRef = useRef<Array<HTMLButtonElement | null>>([])
  const avisoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [valor, setValor] = useState('')
  const [nota, setNota] = useState('')
  const [cuentaId, setCuentaId] = useState<number | null>(null)
  const [segmento, setSegmento] = useState<Segmento>('cuenta')
  const [verOtras, setVerOtras] = useState(false)
  const [otro, setOtro] = useState(() => leerOtro(usuario?.id))
  const botonOtras = useRef<HTMLButtonElement | null>(null)
  const menu = useRef<HTMLUListElement | null>(null)
  const [posMenu, setPosMenu] = useState<CSSProperties | null>(null)
  const [registrado, setRegistrado] = useState<string | null>(null)

  // Solo cuentas activas que no son efectivo, en el orden de uso del servidor (sin datos, el servidor ya manda el orden fijo).
  const noEfectivo = (cuentas.data ?? []).filter((c) => c.tipo !== 'efectivo')
  const orden = masUsadas.data ?? []
  const masUsadasPrimero = [...noEfectivo].sort((a, b) => {
    const i = orden.indexOf(a.id), j = orden.indexOf(b.id)
    return (i < 0 ? 999 : i) - (j < 0 ? 999 : j) || a.id - b.id
  })
  // «Por cuenta» nunca ofrece el efectivo (se cuenta al cerrar el día); el ingreso externo no lleva cuenta (S-160).
  const lista = masUsadasPrimero
  const chips = lista.slice(0, CHIPS)
  const otras = lista.slice(CHIPS)
  // Siempre hay exactamente una cuenta elegida: la que se tocó o, si no, la más usada.
  const cuenta = cuentaId !== null && lista.some((c) => c.id === cuentaId) ? cuentaId : (lista[0]?.id ?? null)
  const nombreCuenta = lista.find((c) => c.id === cuenta)?.nombre ?? 'la cuenta'
  const elegidaEnOtras = otras.find((c) => c.id === cuenta)
  const n = leerNumero(valor)
  const valorMalo = valor.trim() !== '' && (n === null || Number.isNaN(n) || n <= 0)
  // S-159: el ingreso externo no lleva cuenta (el servidor lo guarda siempre en efectivo, Caja General).
  const listo = n !== null && !Number.isNaN(n) && n > 0 && (segmento === 'externo' || cuenta !== null)
  const resumen = n !== null && !Number.isNaN(n) && n > 0
    ? (segmento === 'externo' ? `Se registrará ${pesos(n)} como ingreso externo en efectivo`
      : `Se registrará ${pesos(n)} en ${nombreCuenta}`)
    : null

  const registrar = useMutation({
    mutationFn: async () => {
      if (segmento === 'externo') return (await api.post('/caja/ingresos-externos', { valor: n, nota: nota.trim() || null })).data
      return (await api.post('/caja/ingresos-mostrador', { valor: n, cuenta_pago_id: cuenta, nota: nota.trim() || null })).data
    },
    onSuccess: () => {
      const texto = segmento === 'externo' ? `Registrado: ${pesos(n ?? 0)} como ingreso externo en efectivo`
        : `Registrado: ${pesos(n ?? 0)} en ${nombreCuenta}`
      onCambio()
      qc.invalidateQueries({ queryKey: ['caja'] })
      if (otro) {
        setValor('')
        setNota('')
        setRegistrado(texto)
        setTimeout(() => monto.current?.focus(), 0)
        if (avisoTimer.current) clearTimeout(avisoTimer.current)
        avisoTimer.current = setTimeout(() => setRegistrado(null), AVISO_MS) // el aviso desaparece solo
      } else {
        avisos.mostrar('ok', `${texto}.`, undefined, 5000)
        onCerrar()
      }
    },
  })

  const enviar = () => { if (listo && !registrar.isPending) registrar.mutate() }
  const error = registrar.isError ? mensajeError(registrar.error) : null
  const elegir = (id: number) => { setCuentaId(id); setVerOtras(false); setRegistrado(null); botonOtras.current?.focus() }
  /** Posiciona el menú (position: fixed, en un portal): hacia abajo si cabe; si no, hacia arriba. Ancho mínimo = el del botón. */
  const abrirOtras = () => {
    const r = botonOtras.current?.getBoundingClientRect()
    if (!r) return
    const alto = Math.min(ALTO_MENU, otras.length * 40 + 8)
    const abajo = window.innerHeight - r.bottom - 8
    const arriba = r.top - 8
    const haciaArriba = abajo < alto && arriba > abajo
    setPosMenu(haciaArriba
      ? { left: r.left, minWidth: r.width, bottom: window.innerHeight - r.top + 4, maxHeight: Math.min(ALTO_MENU, arriba) }
      : { left: r.left, minWidth: r.width, top: r.bottom + 4, maxHeight: Math.min(ALTO_MENU, Math.max(abajo, 80)) })
    setVerOtras(true)
  }
  const cerrarOtras = (foco = true) => { setVerOtras(false); if (foco) botonOtras.current?.focus() }
  // Al abrir, el foco va a la cuenta elegida del menú (o a la primera); clic fuera, scroll o cambio de tamaño lo cierran.
  useEffect(() => {
    if (!verOtras) return
    const opciones = menu.current?.querySelectorAll<HTMLButtonElement>('button[role="option"]')
    ;(opciones && ([...opciones].find((o) => o.getAttribute('aria-selected') === 'true') ?? opciones[0]))?.focus()
    const fuera = (e: PointerEvent) => {
      const x = e.target as Node
      if (!menu.current?.contains(x) && !botonOtras.current?.contains(x)) setVerOtras(false)
    }
    const cerrar = () => setVerOtras(false)
    document.addEventListener('pointerdown', fuera)
    window.addEventListener('resize', cerrar)
    return () => { document.removeEventListener('pointerdown', fuera); window.removeEventListener('resize', cerrar) }
  }, [verOtras])
  useEffect(() => () => { if (avisoTimer.current) clearTimeout(avisoTimer.current) }, [])
  const teclasMenu = (e: KeyboardEvent<HTMLUListElement>) => {
    const opciones = [...(menu.current?.querySelectorAll<HTMLButtonElement>('button[role="option"]') ?? [])]
    const i = opciones.findIndex((o) => o === document.activeElement)
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarOtras() }
    else if (e.key === 'Tab') setVerOtras(false)
    else if (e.key === 'ArrowDown') { e.preventDefault(); opciones[(i + 1) % opciones.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opciones[(i - 1 + opciones.length) % opciones.length]?.focus() }
    else if (e.key === 'Home') { e.preventDefault(); opciones[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); opciones[opciones.length - 1]?.focus() }
  }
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
            <input type="checkbox" checked={otro} onChange={(e) => { setOtro(e.target.checked); guardarOtro(usuario?.id, e.target.checked) }} />
            <span>Registrar otro</span>
          </label>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!listo || registrar.isPending}>{registrar.isPending ? 'Registrando…' : 'Registrar ingreso'}</button>
        </>
      )}
    >
      <DialogoSeccion>
        <div className="ingreso-rapido-pila">
          <ControlSegmentado
            id="ingreso-segmento"
            etiqueta="Tipo de ingreso"
            ancho="completo"
            opciones={SEGMENTOS}
            valor={segmento}
            onCambio={(v) => { setSegmento(v); setRegistrado(null); setVerOtras(false); registrar.reset() }}
          />

          {segmento === 'externo' ? (
            <p className="ingreso-fija" aria-label="Destino del ingreso">Caja General · en efectivo</p>
          ) : (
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
                    ref={(b) => { chipsRef.current[chips.length] = b; botonOtras.current = b }}
                    type="button"
                    className={elegidaEnOtras ? 'chip-cuenta activa' : 'chip-cuenta'}
                    aria-haspopup="listbox"
                    aria-expanded={verOtras}
                    aria-pressed={!!elegidaEnOtras}
                    data-escape-local={verOtras ? '' : undefined}
                    onClick={() => (verOtras ? cerrarOtras(false) : abrirOtras())}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown' && !verOtras) { e.preventDefault(); abrirOtras() }
                      else if (e.key === 'Escape' && verOtras) { e.preventDefault(); e.stopPropagation(); cerrarOtras() }
                      else flechas(e, chips.length)
                    }}
                  >{elegidaEnOtras && <span className="chip-check" aria-hidden="true">✓</span>}<span className="chip-nombre">{elegidaEnOtras?.nombre ?? 'Otras'}</span><span aria-hidden="true"> ▾</span></button>
                  {/* Portal en <body>: fuera del contenedor con overflow de la modal, por encima de ella (z-index 90). */}
                  {verOtras && posMenu && createPortal(
                    <ul ref={menu} className="chip-otras-lista" role="listbox" aria-label="Otras cuentas" style={posMenu} data-escape-local="" onKeyDown={teclasMenu}>
                      {otras.map((c) => (
                        <li key={c.id} role="none">
                          <button type="button" role="option" aria-selected={c.id === cuenta} title={etiquetaCuenta(c)} onClick={() => elegir(c.id)}>{c.nombre}</button>
                        </li>
                      ))}
                    </ul>,
                    document.body,
                  )}
                </div>
              )}
            </div>
          </div>
          )}

          <label className="ingreso-campo ingreso-rapido-monto">
            <span className="etiqueta-campo">Monto</span>
            <span className="ingreso-monto-caja">
              <span className="ingreso-monto-prefijo" aria-hidden="true">$</span>
              <CampoMoneda
                entero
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
            {resumen ?? (segmento === 'cuenta' ? AYUDA : null)}
          </small>
          {valorMalo && <small className="ayuda error">El monto debe ser mayor que 0.</small>}
          {registrado && <div className="aviso exito ingreso-registrado" role="status">{registrado}</div>}
          {error && <div className="aviso error" role="alert">{error}</div>}
        </div>
      </DialogoSeccion>
    </Dialogo>
  )
}
