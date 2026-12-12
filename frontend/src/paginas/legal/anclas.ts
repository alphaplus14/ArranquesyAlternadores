// S-177: anclas e índice de las páginas legales (fuera de Markdown.tsx: un .tsx solo exporta componentes).

/** Texto plano de un título (sin **, `código` ni enlaces). */
export const textoPlano = (t: string) => t.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')
/** Ancla de un título: «3. Qué datos» → «que-datos». */
export const anclaDe = (titulo: string) =>
  textoPlano(titulo).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/^\d+\.\s*/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Secciones (títulos «## ») de un texto, para el índice de la página. */
export function indiceDe(texto: string): { ancla: string; titulo: string }[] {
  return texto.replace(/\r/g, '').split('\n')
    .map((l) => /^##\s+(.*)$/.exec(l)?.[1])
    .filter((t): t is string => !!t)
    .map((t) => ({ ancla: anclaDe(t), titulo: textoPlano(t) }))
}
