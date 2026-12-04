// Solo para Vitest (setupFiles en vitest.config.ts); la app no lo importa.
//
// Node 25 trae un `localStorage` global propio que, sin `--localstorage-file`, no tiene métodos
// (`localStorage.clear is not a function`) y tapa al de jsdom. Si eso pasa, se usa el Storage de jsdom
// para que las pruebas den lo mismo en cualquier versión de Node.
const ventana = (globalThis as { jsdom?: { window: Window } }).jsdom?.window

if (ventana) {
  for (const nombre of ['localStorage', 'sessionStorage'] as const) {
    let actual: Storage | undefined
    try { actual = globalThis[nombre] } catch { actual = undefined }
    if (typeof actual?.clear !== 'function') {
      Object.defineProperty(globalThis, nombre, { value: ventana[nombre], configurable: true, writable: true })
    }
  }
}
