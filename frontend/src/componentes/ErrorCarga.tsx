/** S-65: una carga fallida es un aviso fijo con «Reintentar», nunca una lista vacía. */
export default function ErrorCarga({ onReintentar, texto = 'No se pudo cargar la información.' }: { onReintentar: () => void; texto?: string }) {
  return (
    <div className="aviso error" role="alert">
      {texto}{' '}
      <button type="button" className="enlace" onClick={onReintentar}>Reintentar</button>
    </div>
  )
}
