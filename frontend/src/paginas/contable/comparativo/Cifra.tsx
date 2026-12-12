import type { ReactNode } from 'react'
import Icono from '../../../componentes/Icono'
import { pesos } from '../../../componentes/numeros'
import type { Valor, Variacion } from '../Comparativo'
import { AreaIcono, type Area } from './Bloque'
import Muestra from './Muestra'
import { irABloque } from './navegacion'
import { SIN_DATOS, TextoVariacion } from './TextoVariacion'

/**
 * S-147: cifras del Comparativo, en tres niveles de lectura:
 * - «resumen»: tarjeta de arriba, la más fuerte (icono y acento del área);
 * - «principal»: la cifra destacada de cada bloque;
 * - fila de «Detalle»: las secundarias, compactas y alineadas.
 * En todas, el mes A va primero, con peso fuerte y cuadro lleno; el mes B después, en tono secundario y cuadro a rayas.
 * Los textos y las cifras son los mismos que entrega el servidor: aquí no se calcula nada.
 * S-175: la tarjeta del resumen lleva a su bloque, y la cifra principal muestra la proporción A/B con dos barras cortas
 * (en lugar de un gráfico de dos columnas que repetía la misma cifra).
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

/** Tarjeta del resumen: el mes A arriba con su valor grande; el mes B en una línea más chica. Con `destino`, el título lleva al bloque. */
export function CifraComparada({ titulo, a, b, textoA, textoB, cambio, tamano, area, destino }: {
  titulo: string; a: string; b: string; textoA: string; textoB: string; cambio: ReactNode; tamano: 'resumen' | 'principal'; area?: Area; destino?: string
}) {
  return (
    <div className={`comp-cifra comp-cifra-${tamano}${destino ? ' comp-cifra-enlazada' : ''}`} data-area={area}>
      {destino ? (
        <a className="comp-cifra-titulo comp-cifra-enlace" href={`#${destino}`} aria-label={`${titulo}: ir al detalle`} onClick={(e) => irABloque(e, destino)}>
          {area && <AreaIcono area={area} />}<span>{titulo}</span>
          <span className="comp-cifra-ir" aria-hidden="true"><Icono nombre="abrir" /></span>
        </a>
      ) : <span className="comp-cifra-titulo">{area && <AreaIcono area={area} />}{titulo}</span>}
      <span className="comp-cifra-a"><span className="comp-mes"><Muestra periodo="a" />{a}</span><strong>{textoA}</strong></span>
      <span className="comp-cifra-b"><span className="comp-mes"><Muestra periodo="b" />{b}</span><span>{textoB}</span></span>
      {cambio}
    </div>
  )
}

export default function Cifra({ titulo, valor, a, b, formato = pesos, area, destino }: {
  titulo: string; valor: Valor; a: string; b: string; formato?: (n: string) => string; area?: Area; destino?: string
}) {
  return (
    <CifraComparada
      titulo={titulo} a={a} b={b} tamano="resumen" area={area} destino={destino}
      textoA={formato(valor.a)} textoB={valorB(valor, formato)}
      cambio={<Cambio v={valor.variacion} b={b} referencia />}
    />
  )
}

/** Barra horizontal de un mes, proporcional al mayor de los dos. Sin datos, no hay barra (solo el texto). */
function Barra({ periodo, valor, maximo }: { periodo: 'a' | 'b'; valor: number | null; maximo: number }) {
  const ancho = valor === null || maximo <= 0 ? 0 : Math.max(valor > 0 ? 1.5 : 0, (Math.max(0, valor) / maximo) * 100)
  return (
    <span className="comp-par-pista" aria-hidden="true">
      {ancho > 0 && <span className={`comp-par-barra comp-par-${periodo}`} style={{ width: `${ancho}%` }} />}
    </span>
  )
}

/**
 * Cifra principal de un bloque: cada mes en su renglón (marca, mes y valor) con una barra de la misma escala debajo,
 * y la variación al pie. Las barras son de apoyo (aria-hidden): los valores ya están escritos.
 */
export function CifraPrincipal({ titulo, valor, a, b, formato = pesos }: { titulo: string; valor: Valor; a: string; b: string; formato?: (n: string) => string }) {
  const numA = Number(valor.a)
  const numB = valor.b === null ? null : Number(valor.b)
  const maximo = Math.max(0, numA, numB ?? 0)
  return (
    <div className="comp-cifra comp-cifra-principal">
      <span className="comp-cifra-titulo">{titulo}</span>
      <span className="comp-cifra-a">
        <span className="comp-mes"><Muestra periodo="a" />{a}</span><strong>{formato(valor.a)}</strong>
        <Barra periodo="a" valor={numA} maximo={maximo} />
      </span>
      <span className="comp-cifra-b">
        <span className="comp-mes"><Muestra periodo="b" />{b}</span><span>{valorB(valor, formato)}</span>
        <Barra periodo="b" valor={numB} maximo={maximo} />
      </span>
      <Cambio v={valor.variacion} b={b} referencia />
    </div>
  )
}

/**
 * Fila del «Detalle»: nombre, valor A, valor B y variación en columnas alineadas (en bloques angostos, en dos o tres líneas).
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
