/**
 * S-175: mientras llega la primera respuesta, cajas con la misma forma de la pantalla (cinco tarjetas del resumen y los
 * dos grupos de bloques), para que al llegar las cifras nada salte de lugar.
 */
export default function Esqueleto() {
  return (
    <div className="comp-esqueleto" aria-busy="true">
      <p className="solo-lector" role="status">Cargando el comparativo…</p>
      <div className="comp-resumen">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="comp-esqueleto-caja comp-esqueleto-resumen" />)}
      </div>
      <div className="comp-grupos">
        {[0, 1].map((i) => <div key={i} className="comp-esqueleto-caja comp-esqueleto-bloque" />)}
      </div>
    </div>
  )
}
