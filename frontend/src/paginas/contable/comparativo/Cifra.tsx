import type { ReactNode } from 'react'
import { pesos } from '../../../componentes/numeros'
import type { Valor, Variacion } from '../Comparativo'
import { AreaIcono, type Area } from './Bloque'
import Muestra from './Muestra'
import { SIN_DATOS, TextoVariacion } from './TextoVariacion'

/**
 * S-147: cifras del Comparativo, en tres niveles de lectura:
 * - «resumen»: tarjeta de arriba, la más fuerte (icono y acento del área);
 * - «principal»: la cifra destacada de cada bloque, junto a su gráfico;
 * - fila de «Detalle»: las secundarias, compactas y alineadas.
 * En todas, el mes A va primero, con peso fuerte y cuadro lleno; el mes B después, en tono secundario y cuadro a rayas.
 * Los textos y las cifras son los mismos que entrega el servidor: aquí no se calcula nada.
 */

const valorB = (valor: Valor, formato: (n: string) => string) => (valor.b === null ? SIN_DATOS : formato(valor.b))

/** Variación neutra y, en las cifras grandes, «frente a <mes B>» visible cuando hay una variación que leer. */
export function Cambio({ v, b, referencia = false }: { v: Variacion; b: string; referencia?: boolean }) {
  const conReferencia = referencia && (v.estado === 'nuevo' || (v.estado === 'normal' && v.porcentaje !== null))
  return (
    <span className="comp-cambio">
      <TextoVariacion v={v} />
      {conReferencia && <span className="comp-cambio-ref">frente a {b}</span>}
    </span>
  )
}

/** Cifra grande (resumen o principal del bloque): el mes A arriba con su valor grande; el mes B en una línea más chica. */
export function CifraComparada({ titulo, a, b, textoA, textoB, cambio, tamano, area }: {
  titulo: string; a: string; b: string; textoA: string; textoB: string; cambio: ReactNode; tamano: 'resumen' | 'principal'; area?: Area
}) {
  return (
    <div className={`comp-cifra comp-cifra-${tamano}`} data-area={area}>
      <span className="comp-cifra-titulo">{area && <AreaIcono area={area} />}{titulo}</span>
      <span className="comp-cifra-a"><span className="comp-mes"><Muestra periodo="a" />{a}</span><strong>{textoA}</strong></span>
      <span className="comp-cifra-b"><span className="comp-mes"><Muestra periodo="b" />{b}</span><span>{textoB}</span></span>
      {cambio}
    </div>
  )
}

export default function Cifra({ titulo, valor, a, b, formato = pesos, tamano, area }: {
  titulo: string; valor: Valor; a: string; b: string; formato?: (n: string) => string; tamano: 'resumen' | 'principal'; area?: Area
}) {
  return (
    <CifraComparada
      titulo={titulo} a={a} b={b} tamano={tamano} area={area}
      textoA={formato(valor.a)} textoB={valorB(valor, formato)}
      cambio={<Cambio v={valor.variacion} b={b} referencia />}
    />
  )
}

/**
 * Fila del «Detalle»: nombre, valor A, valor B y variación en columnas alineadas (en pantallas angostas, en tres líneas).
 * Cada valor lleva la marca de su mes y, para lectores de pantalla, el nombre del mes.
 */
export function FilaComparada({ titulo, a, b, textoA, textoB, cambio }: { titulo: string; a: string; b: string; textoA: string; textoB: string; cambio: ReactNode }) {
  return (
    <li className="comp-fila">
      <span className="comp-fila-nombre">{titulo}</span>
      <span className="comp-fila-a"><Muestra periodo="a" /><span className="solo-lector">{a}: </span><strong>{textoA}</strong></span>
      <span className="comp-fila-b"><Muestra periodo="b" /><span className="solo-lector">{b}: </span><span>{textoB}</span></span>
      <span className="comp-fila-cambio">{cambio}</span>
    </li>
  )
}

export function Fila({ titulo, valor, a, b, formato = pesos }: { titulo: string; valor: Valor; a: string; b: string; formato?: (n: string) => string }) {
  return <FilaComparada titulo={titulo} a={a} b={b} textoA={formato(valor.a)} textoB={valorB(valor, formato)} cambio={<TextoVariacion v={valor.variacion} />} />
}
