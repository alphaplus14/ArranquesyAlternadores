import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import { type MovimientoCaja, type ResumenCaja } from '../../../api/tipos'
import { useAviso } from '../../../componentes/Avisos'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { formatoNumero, leerNumero, pesos } from '../../../componentes/numeros'
import { useCuentasPago } from '../../../hooks/useCatalogos'
import ConfirmarEnFila from '../venta/ConfirmarEnFila'

const MOTIVO_ANULAR = 'Registrado por error'
const CLAVE_CUENTA = 'caja.cuadre.ultima-cuenta'

/**
 * RF-25 / RF-26 (S-157, provisional): «Cuadre del día», con la estructura del Excel. Solo en los días por registro, hoy y sin
 * cerrar. 1) «Ventas en efectivo del día (papelito)»: UN total; cambiarlo anula el anterior solo. 2) «Ventas por bancos / datáfono /
 * llaves / Nequi»: fila editable al final (Enter agrega y devuelve el foco al detalle; la cuenta recuerda la última usada), con
 * «Anular» en dos pasos en la fila. 3) «Ventas a crédito del día»: solo lectura. Los gastos, el ingreso externo, los recaudos SAS/Henry y
 * los empleados son los movimientos de siempre, en el panel de abajo (no se duplica su lógica).
 */
export function CuadreDelDia({ movimientos, resumen, onCambio }: { movimientos: MovimientoCaja[]; resumen: ResumenCaja; onCambio: () => void }) {
  const qc = useQueryClient()
  const avisos = useAviso()
  const cuentas = useCuentasPago()
  const detalle = useRef<HTMLInputElement>(null)
  const actual = resumen.cuadre_dia?.papelito ?? '0'
  const [papelito, setPapelito] = useState<string | null>(null) // null = sin tocar: muestra el guardado
  const [nota, setNota] = useState('')
  const [valor, setValor] = useState('')
  const [cuentaId, setCuentaId] = useState<number | null>(() => {
    const g = Number(localStorage.getItem(CLAVE_CUENTA))
    return Number.isFinite(g) && g > 0 ? g : null
  })
  const [anulando, setAnulando] = useState<number | null>(null)

  const otras = useMemo(() => (cuentas.data ?? []).filter((c) => c.tipo !== 'efectivo'), [cuentas.data])
  const cuenta = cuentaId !== null && otras.some((c) => c.id === cuentaId) ? cuentaId : (otras[0]?.id ?? null)
  const filas = useMemo(() => movimientos.filter((m) => m.grupo === 'ingreso_mostrador' && m.cuenta.tipo !== 'efectivo'), [movimientos])

  const refrescar = () => { onCambio(); qc.invalidateQueries({ queryKey: ['caja'] }) }

  const textoPapelito = papelito ?? (Number(actual) > 0 ? formatoNumero(Math.round(Number(actual))) : '')
  const nP = leerNumero(textoPapelito)
  const papelitoValido = nP !== null && !Number.isNaN(nP) && nP > 0
  const cambio = papelito !== null && papelitoValido && nP !== Math.round(Number(actual))
  const guardarPapelito = useMutation({
    mutationFn: async () => (await api.post('/caja/total-diario', { valor: nP })).data,
    onSuccess: () => { setPapelito(null); refrescar(); avisos.mostrar('ok', `Ventas en efectivo del día: ${pesos(nP ?? 0)}.`, undefined, 5000) },
  })

  const n = leerNumero(valor)
  const valorMalo = valor.trim() !== '' && (n === null || Number.isNaN(n) || n <= 0)
  const listo = n !== null && !Number.isNaN(n) && n > 0 && cuenta !== null
  const agregar = useMutation({
    mutationFn: async () => (await api.post('/caja/ingresos-mostrador', { valor: n, cuenta_pago_id: cuenta, nota: nota.trim() || null })).data,
    onSuccess: () => {
      const nombre = otras.find((c) => c.id === cuenta)?.nombre ?? 'la cuenta'
      setValor(''); setNota(''); refrescar()
      avisos.mostrar('ok', `${pesos(n ?? 0)} registrado en ${nombre}.`, undefined, 5000)
      setTimeout(() => detalle.current?.focus(), 0)
    },
  })
  const anular = useMutation({
    mutationFn: async (id: number) => (await api.post(`/caja/movimientos/${id}/anulaciones`, { motivo: MOTIVO_ANULAR })).data,
    onSuccess: () => { setAnulando(null); refrescar(); avisos.mostrar('ok', 'Registro anulado.', undefined, 5000); setTimeout(() => detalle.current?.focus(), 0) },
    onError: () => setAnulando(null),
  })
  const enviar = (e: FormEvent) => { e.preventDefault(); if (listo && !agregar.isPending) agregar.mutate() }
  const error = guardarPapelito.isError ? mensajeError(guardarPapelito.error) : agregar.isError ? mensajeError(agregar.error) : anular.isError ? mensajeError(anular.error) : null

  return (
    <section className="tarjeta-pagina cuadre-dia" aria-label="Cuadre del día">
      <div className="cuadre-bloque">
        <h3>1. Ventas en efectivo del día (papelito)</h3>
        <form className="cuadre-papelito" onSubmit={(e) => { e.preventDefault(); if (cambio && !guardarPapelito.isPending) guardarPapelito.mutate() }}>
          <label>
            <span className="etiqueta-campo">Ventas en efectivo del día (papelito)</span>
            <CampoMoneda
              entero
              autoComplete="off"
              placeholder="Ej: 2.853.600"
              value={textoPapelito}
              aria-invalid={papelito !== null && papelito.trim() !== '' && !papelitoValido}
              aria-describedby="cuadre-papelito-ayuda"
              onChange={(e) => { setPapelito(e.target.value); guardarPapelito.reset() }}
            />
          </label>
          <button type="submit" className="primario" disabled={!cambio || guardarPapelito.isPending}>{Number(actual) > 0 ? 'Corregir total' : 'Guardar total'}</button>
        </form>
        <small id="cuadre-papelito-ayuda" className="ayuda">Incluye arreglos, revisiones y cablería cobrados en efectivo. Al corregirlo, el anterior se anula solo.</small>
      </div>

      <div className="cuadre-bloque">
        <h3>2. Ventas por bancos / datáfono / llaves / Nequi</h3>
        <table className="tabla-caja cuadre-tabla">
          <thead><tr><th scope="col">Detalle</th><th scope="col">Cuenta</th><th scope="col" className="col-numero">Valor</th><th scope="col"><span className="solo-lector">Acciones</span></th></tr></thead>
          <tbody>
            {filas.map((m) => (
              <tr key={m.id} className={m.anulacion ? 'anulado' : undefined}>
                <td>{m.concepto === m.categoria.nombre ? <span className="ayuda">—</span> : m.concepto}{m.anulacion && <small className="bloque">Anulado: {m.anulacion.motivo}</small>}</td>
                <td>{m.cuenta.nombre}</td>
                <td className="col-numero">{pesos(m.valor)}</td>
                <td className="col-accion">
                  {!m.anulacion && (
                    <ConfirmarEnFila
                      confirmando={anulando === m.id}
                      pendiente={anular.isPending}
                      nombre={`¿Anular ${pesos(m.valor)} en ${m.cuenta.nombre}?`}
                      pregunta={<>¿Anular?</>}
                      onCancelar={() => setAnulando(null)}
                      onConfirmar={() => anular.mutate(m.id)}
                      boton={<button type="button" className="secundario compacto" aria-label={`Anular ${pesos(m.valor)} en ${m.cuenta.nombre}`} onClick={() => setAnulando(m.id)}>Anular</button>}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>
                <form className="cuadre-fila-nueva" onSubmit={enviar} aria-label="Agregar venta por otra cuenta">
                  <label>
                    <span className="etiqueta-campo">Detalle (opcional)</span>
                    <input ref={detalle} autoFocus autoComplete="off" maxLength={120} placeholder="Detalle o nota (ej. PTE, facturada el 13)" value={nota} onChange={(e) => setNota(e.target.value)} />
                  </label>
                  <label>
                    <span className="etiqueta-campo">Cuenta</span>
                    <select value={cuenta ?? ''} onChange={(e) => { const id = Number(e.target.value); setCuentaId(id); localStorage.setItem(CLAVE_CUENTA, String(id)) }}>
                      {otras.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className="etiqueta-campo">Valor</span>
                    <CampoMoneda entero autoComplete="off" placeholder="Ej: 85.000" value={valor} aria-invalid={valorMalo} onChange={(e) => { setValor(e.target.value); agregar.reset() }} />
                  </label>
                  <button type="submit" className="primario" disabled={!listo || agregar.isPending}>{agregar.isPending ? 'Agregando…' : 'Agregar'}</button>
                </form>
                {valorMalo && <small className="ayuda error">El valor debe ser mayor que 0.</small>}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="cuadre-bloque">
        <h3>3. Ventas a crédito del día</h3>
        <p className="cuadre-credito"><strong>{pesos(resumen.ventas_credito)}</strong> <span className="ayuda">calculado desde los registros de crédito del día (solo lectura)</span></p>
      </div>
      {error && <div className="aviso error" role="alert">{error}</div>}
    </section>
  )
}
