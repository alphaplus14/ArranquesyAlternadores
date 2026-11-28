import type { Ambiguo, OpcionAmbigua } from './ambiguo'

/** S-25: el código leído coincide con varias referencias del mismo proveedor; se elige una. */
export function EleccionAmbigua({ ambiguo, onElegir, onCancelar }: { ambiguo: Ambiguo; onElegir: (o: OpcionAmbigua) => void; onCancelar: () => void }) {
  return (
    <div
      className="aviso atencion eleccion-codigo"
      role="group"
      aria-labelledby="codigo-ambiguo-titulo"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancelar() } }}
    >
      <p id="codigo-ambiguo-titulo">Código ambiguo: <strong>{ambiguo.codigo}</strong> coincide con varias referencias de este proveedor. ¿Cuál es?</p>
      <div className="opciones-codigo">
        {ambiguo.opciones.map((o, n) => (
          <button key={o.id} type="button" className="secundario" autoFocus={n === 0} onClick={() => onElegir(o)}>
            <strong>{o.codigo_referencia}</strong>
            {o.codigo_fabricante && <small> · código de barras {o.codigo_fabricante}</small>}
            <small> · {o.descripcion}</small>
          </button>
        ))}
        <button type="button" className="enlace" onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  )
}
