import { mes } from '../lib/formato'

/** Meses 'AAAA-MM' de desde a hasta (incluidos). */
export function mesesEntre(desde: string, hasta: string): string[] {
  const out: string[] = []
  let [a, m] = desde.split('-').map(Number)
  const [a2, m2] = hasta.split('-').map(Number)
  while (a < a2 || (a === a2 && m <= m2)) { out.push(`${a}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; a++ } }
  return out
}

/**
 * Mes y año en dos listas (el mismo control del simulador y del corte del tablero). Al cambiar de año conserva el
 * mes si existe en ese año; si no, toma el más cercano. marca: mes que se rotula (p. ej. 'hoy').
 */
export function SelectorMes({ opciones, valor, cambiar, compacto = false, marca, id = 'mes' }: {
  opciones: string[]; valor: string; cambiar: (v: string) => void; compacto?: boolean; marca?: { mes: string; texto: string }; id?: string
}) {
  const anios = [...new Set(opciones.map((o) => o.slice(0, 4)))]
  const [a, m] = valor.split('-')
  const delAnio = opciones.filter((o) => o.startsWith(a))
  const fijarAnio = (na: string) => {
    const l = opciones.filter((o) => o.startsWith(na))
    cambiar(l.find((o) => o.slice(5) === m) ?? (na < a ? l[l.length - 1] : l[0]))
  }
  const sel = compacto ? 'min-h-7 rounded-control border border-linea bg-papel px-1.5 text-[12.5px] text-tinta' : 'rounded-control border border-linea bg-papel px-2 py-1.5 text-sm'
  const nombre = (o: string) => `${mes(o, true).split(' ')[0]}${marca?.mes === o ? ` (${marca.texto})` : ''}`
  if (compacto) return (
    <span className="inline-flex items-center gap-1">
      <label className="sr-only" htmlFor={`${id}-m`}>Mes</label>
      <select id={`${id}-m`} className={sel} value={valor} onChange={(e) => cambiar(e.target.value)}>
        {delAnio.map((o) => <option key={o} value={o}>{nombre(o)}</option>)}
      </select>
      <label className="sr-only" htmlFor={`${id}-a`}>Año</label>
      <select id={`${id}-a`} className={sel} value={a} onChange={(e) => fijarAnio(e.target.value)}>
        {anios.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
    </span>
  )
  return (
    <div className="flex gap-2">
      <label className="flex flex-col gap-1 text-xs text-tinta-2">Mes
        <select className={sel} value={valor} onChange={(e) => cambiar(e.target.value)}>
          {delAnio.map((o) => <option key={o} value={o}>{nombre(o)}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-tinta-2">Año
        <select className={sel} value={a} onChange={(e) => fijarAnio(e.target.value)}>
          {anios.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </label>
    </div>
  )
}
