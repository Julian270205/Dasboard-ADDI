// Patrón de lectura de todas las pantallas: lo crítico afuera (2 a 4 cosas) y al lado una tarjeta que despliega
// todo lo demás para revisar a profundidad. El detalle de un indicador o de una brecha vive en el panel lateral.
import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { mes, num } from '../lib/formato'
import { fijarTodos, montados, useAbierto, usePerfilLectura } from '../lib/perfil'
import { useTablero } from '../lib/tablero'
import type { Semaforo as TSemaforo } from '../lib/tipos'
import { SEMAFORO } from './ui'

/** Modo exportación: 'completo' fuerza todo abierto; 'resumen' deja solo lo crítico. */
export type Exportacion = false | 'resumen' | 'completo'
export const ModoExportar = createContext<Exportacion>(false)
export const useExportando = () => useContext(ModoExportar)

export type Forma = TSemaforo | 'anticipada' | 'decision' | 'info'
export interface Critico { forma: Forma; texto: ReactNode; valor?: ReactNode; nota?: ReactNode; abrir?: () => void; clave?: string }

const FORMA: Record<Exclude<Forma, TSemaforo>, { f: string; c: string; t: string }> = {
  anticipada: { f: '▲', c: 'text-ambar', t: 'Alerta anticipada' },
  decision: { f: '◆', c: 'text-acento', t: 'Requiere decisión' },
  info: { f: '•', c: 'text-tinta-3', t: '' },
}

function Marca({ forma }: { forma: Forma }) {
  const s = forma in SEMAFORO ? SEMAFORO[forma as TSemaforo] : null
  const x = s ? { f: s.forma, c: s.color, t: s.texto } : FORMA[forma as keyof typeof FORMA]
  return <span aria-hidden={!x.t} title={x.t} className={`w-4 shrink-0 text-center ${x.c}`}>{x.f}{x.t && <span className="sr-only"> {x.t}</span>}</span>
}

export function ListaCriticos({ items, vacio = 'Todo en meta' }: { items: Critico[]; vacio?: ReactNode }) {
  if (!items.length) return <p className="m-0 flex items-center gap-2 text-[14px] text-verde"><span aria-hidden="true">✓</span>{vacio}</p>
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {items.map((c, k) => {
        const fila = (
          <>
            <Marca forma={c.forma} />
            <span className="min-w-0 flex-1 leading-snug">{c.texto}{c.nota && <span className="block text-xs text-tinta-2">{c.nota}</span>}</span>
            {c.valor != null && <span className="cifra shrink-0 text-[15px] font-semibold">{c.valor}</span>}
            {c.abrir && <span aria-hidden="true" className="no-imprimir shrink-0 text-tinta-3">›</span>}
          </>
        )
        const cls = 'flex w-full items-start gap-2.5 py-2 text-left text-[13.5px]'
        return (
          <li key={c.clave ?? k} className={k ? 'border-t border-linea-2' : ''}>
            {c.abrir ? <button type="button" onClick={c.abrir} className={`${cls} rounded-control hover:bg-lienzo`}>{fila}</button> : <div className={cls}>{fila}</div>}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Bloque de una pantalla. id = "pagina.bloque" (lo usan los perfiles y ?abrir=). ancla = #ancla de la URL; si la URL
 * llega con ese #ancla el bloque abre solo (los enlaces "Abrir el plan" de la General apuntan a /estrategia#plan).
 */
export function Bloque({ id, ancla, titulo, conclusion, criticos, vacio, contenido, destacado, children, elementos }: {
  id: string; ancla?: string; titulo: string; conclusion?: ReactNode; criticos: Critico[]; vacio?: ReactNode
  /** Qué hay dentro de la tarjeta de profundidad, en pocas palabras ("11 áreas · 2 gráficas · hoja de ruta"). */
  contenido: string
  /** Gráfica principal que queda afuera, debajo de lo crítico (opcional). */
  destacado?: ReactNode
  children: ReactNode
  elementos?: string
}) {
  const exportando = useExportando()
  const [guardado, fijar] = useAbierto(id)
  const { hash } = useLocation()
  const a = ancla ?? id.split('.').pop()!
  const abierto = exportando ? exportando === 'completo' : guardado || hash === `#${a}`
  useEffect(() => { montados.add(id); return () => { montados.delete(id) } }, [id])
  const alertas = criticos.filter((c) => c.forma === 'rojo' || c.forma === 'decision').length

  return (
    <section id={a} className="flex scroll-mt-48 flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="m-0 border-l-[3px] border-acento pl-3 text-[19px] font-semibold tracking-tight">{titulo}{elementos && <span className="ml-2 text-xs font-normal text-tinta-3">{elementos}</span>}</h2>
        {conclusion && <p className="m-0 max-w-3xl text-[13.5px] text-tinta-2">{conclusion}</p>}
      </div>
      <div className={`grid grid-cols-1 gap-4 ${exportando ? '' : 'lg:grid-cols-[minmax(0,1fr)_300px]'}`}>
        <div className="no-cortar rounded-tarjeta border border-linea bg-papel px-5 py-3">
          <ListaCriticos items={criticos} vacio={vacio} />
        </div>
        {!exportando && (
          <button type="button" aria-expanded={abierto} aria-controls={`prof-${a}`} onClick={() => fijar(!abierto)}
            className={`group flex flex-col justify-between gap-3 rounded-tarjeta border p-4 text-left transition-colors ${abierto ? 'border-acento bg-acento-suave' : 'border-linea bg-papel hover:border-acento'}`}>
            <span className="flex items-start justify-between gap-2">
              <span className="flex flex-col gap-0.5">
                <span className="text-[14px] font-semibold">{abierto ? 'Cerrar el detalle' : 'Ver a profundidad'}</span>
                <span className="text-xs text-tinta-2">{contenido}</span>
              </span>
              <span aria-hidden="true" className={`mt-0.5 text-lg leading-none text-acento transition-transform ${abierto ? 'rotate-90' : ''}`}>›</span>
            </span>
            {alertas > 0 && !abierto && <span className="w-fit rounded-control bg-fuera-fondo px-2 py-0.5 text-xs font-semibold text-rojo">{alertas} {alertas === 1 ? 'punto requiere' : 'puntos requieren'} atención</span>}
          </button>
        )}
      </div>
      {destacado}
      {abierto && <div id={`prof-${a}`} className="flex flex-col gap-4 border-l-2 border-acento/40 pl-4">{children}</div>}
      {exportando === 'resumen' && <p className="m-0 text-xs text-tinta-3">Detalle en el tablero: {contenido}.</p>}
    </section>
  )
}

/** Encabezado de página con "Abrir todo / Cerrar todo" (no sale al exportar). */
export function Pagina({ titulo, descripcion, children }: { titulo: string; descripcion?: ReactNode; children: ReactNode }) {
  const exportando = useExportando()
  const { clave } = usePerfilLectura()
  return (
    <div className="flex flex-col gap-9">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h1 className="m-0 text-[24px] font-semibold tracking-tight">{titulo}</h1>
          {descripcion && <p className="m-0 text-[13.5px] text-tinta-2">{descripcion}</p>}
        </div>
        {!exportando && (
          <div className="no-imprimir flex gap-1 text-[13px]">
            <button type="button" onClick={() => fijarTodos(clave, true)} className="rounded-control px-2.5 py-1.5 text-tinta-2 hover:bg-papel hover:text-tinta">Abrir todo</button>
            <button type="button" onClick={() => fijarTodos(clave, false)} className="rounded-control px-2.5 py-1.5 text-tinta-2 hover:bg-papel hover:text-tinta">Cerrar todo</button>
          </div>
        )}
      </div>
      {children}
    </div>
  )
}

/**
 * Lo crítico de un grupo de indicadores: rojos, luego amarillos y alertas anticipadas (≥ 50 % de pasar a rojo en
 * 3 meses). Cada uno abre su panel de detalle.
 */
export function useCriticosDe(ids: string[], max = 4): { items: Critico[]; enMeta: number; total: number } {
  const { IND, abrirIndicador } = useTablero()
  const lista = ids.map((id) => IND[id]).filter(Boolean)
  const orden: Record<string, number> = { rojo: 0, amarillo: 1 }
  const malos = lista.filter((i) => i.estado?.semaforo === 'rojo' || i.estado?.semaforo === 'amarillo')
    .sort((a, b) => orden[a.estado!.semaforo] - orden[b.estado!.semaforo])
  const anticip = lista.filter((i) => i.estado?.semaforo === 'verde' && (i.pronostico?.prob_rojo_3m ?? 0) >= 0.5)
  const valor = (v: number | null | undefined, u: string) => <>{num(v)}{u === '%' ? ' %' : ''}</>
  const items: Critico[] = [
    ...malos.map((i) => ({
      clave: i.id, forma: i.estado!.semaforo as Forma, texto: i.nombre, valor: valor(i.estado?.valor, i.unidad),
      nota: i.sentido === 'Rango' ? `Rango sano ${num(i.rango_min)} a ${num(i.rango_max)}` : `Meta ${num(i.estado?.meta)} · ${i.responsable}`,
      abrir: () => abrirIndicador(i.id),
    })),
    ...anticip.map((i) => ({
      clave: i.id, forma: 'anticipada' as Forma, texto: i.nombre, valor: valor(i.estado?.valor, i.unidad),
      nota: `${num(100 * (i.pronostico!.prob_rojo_3m ?? 0), 0)} % de pasar a rojo en 3 meses`, abrir: () => abrirIndicador(i.id),
    })),
  ].slice(0, max)
  return { items, enMeta: lista.filter((i) => i.estado?.semaforo === 'verde').length, total: lista.length }
}

/** Texto para cuando no hay nada crítico: "Todo en meta: 5 de 5 indicadores" o la línea base. */
export function TextoVacio({ enMeta, total }: { enMeta: number; total: number }) {
  const { D } = useTablero()
  return enMeta === total ? <>Todo en meta: {total} de {total} indicadores</>
    : <>Nada en rojo ni en riesgo. {enMeta} en meta; el resto en línea base hasta que su meta rija (corte {mes(D.cortes.vigente)}).</>
}
