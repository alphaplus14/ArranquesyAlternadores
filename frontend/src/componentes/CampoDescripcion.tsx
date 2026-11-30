import { useId, type Ref } from 'react'

/**
 * Campo «Descripción (vehículo o detalle)» de una referencia (RF-01, RF-04; S-123). Si la categoría tiene nombre del
 * producto se ve como un chip fijo a la izquierda del input («REGULADOR | Ej.: MAZDA 3»); el input trae solo el detalle.
 * Debajo, la vista previa («Se guardará como: REGULADOR MAZDA 3»). Sin prefijo se comporta como un campo de texto normal.
 */
export default function CampoDescripcion({ prefijo, valor, onCambio, inputRef, vistaPrevia, requerido = true, placeholder = 'Ej.: RENAULT 9' }: {
  /** Nombre del producto de la categoría en mayúscula; '' = sin prefijo. */
  prefijo: string
  /** Solo el detalle (sin el prefijo). */
  valor: string
  onCambio: (detalle: string) => void
  inputRef?: Ref<HTMLInputElement>
  vistaPrevia?: { texto: string; error: boolean } | null
  requerido?: boolean
  placeholder?: string
}) {
  const id = useId()
  const idPrefijo = `${id}-prefijo`
  const idVista = `${id}-vista`
  return (
    <div className="campo-descripcion">
      <label htmlFor={id}>Descripción (vehículo o detalle)</label>
      <div className={prefijo ? 'campo-prefijo con-prefijo' : 'campo-prefijo'}>
        {prefijo && <span id={idPrefijo} className="chip-prefijo" title="Nombre del producto de la categoría: inicia la descripción">{prefijo}</span>}
        <input
          id={id}
          ref={inputRef}
          required={requerido}
          maxLength={255}
          autoComplete="off"
          placeholder={placeholder}
          aria-describedby={[prefijo ? idPrefijo : null, vistaPrevia ? idVista : null].filter(Boolean).join(' ') || undefined}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
        />
      </div>
      {vistaPrevia && <p id={idVista} aria-live="polite" className={vistaPrevia.error ? 'ayuda error' : 'ayuda'}>{vistaPrevia.texto}</p>}
    </div>
  )
}
