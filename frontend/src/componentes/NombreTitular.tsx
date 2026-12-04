/**
 * RF-29: nombre de proveedor o cliente en la fila de una tabla del módulo contable: semibold (600), color de texto
 * principal, una línea con elipsis y el nombre completo en title. Un solo componente para todas las tablas.
 */
export default function NombreTitular({ nombre }: { nombre: string }) {
  return <span className="nombre-titular" title={nombre}>{nombre}</span>
}
