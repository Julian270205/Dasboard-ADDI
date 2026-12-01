import { useQuery } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from './api'
import { promedio } from './formato'
import type { Indicador, ObjetivoCobit, Semaforo, Simulador, Tablero, Vista } from './tipos'

export const PERSPECTIVAS = ['Financiera', 'Cliente', 'Procesos internos', 'Aprendizaje y crecimiento'] as const
export const DOMINIOS = { EDM: 'Evaluar, dirigir y monitorear', APO: 'Alinear, planificar y organizar', BAI: 'Construir, adquirir e implementar', DSS: 'Entregar, dar servicio y soporte', MEA: 'Monitorear, evaluar y valorar' } as const
export type Dominio = keyof typeof DOMINIOS
export const LISTA_DOMINIOS = Object.keys(DOMINIOS) as Dominio[]
export const NIVELES = ['Incompleto', 'Realizado', 'Gestionado', 'Establecido', 'Predecible', 'Optimizado']

/** La vista (una sola fecha para toda la pantalla) viaja como parámetro: sin vista manda config.vista_defecto. */
export function useTableroQuery(vista?: Vista) {
  return useQuery({
    queryKey: ['tablero', vista ?? 'defecto'], queryFn: () => api<Tablero>(vista ? `/tablero?vista=${vista}` : '/tablero'),
    staleTime: 30_000, refetchInterval: 120_000, placeholderData: (previo) => previo,
  })
}

export function useSimuladorQuery() {
  return useQuery({ queryKey: ['simulador'], queryFn: () => api<Simulador>('/simulador'), staleTime: 300_000 })
}

const CLAVE_VISTA = 'addi.vista'
/** Recuerda la vista del lector en este navegador (comodidad, no dato compartido). */
export function useVistaGuardada(): [Vista | undefined, (v: Vista) => void] {
  const [v, setV] = useState<Vista | undefined>(() => {
    try { const x = localStorage.getItem(CLAVE_VISTA); return x === 'hoy' || x === 'escenario' || /^\d{4}-\d{2}$/.test(x ?? '') ? (x as Vista) : undefined } catch { return undefined }
  })
  const guardar = useCallback((x: Vista) => { setV(x); try { localStorage.setItem(CLAVE_VISTA, x) } catch { /* sin almacenamiento */ } }, [])
  return [v, guardar]
}

interface Filtros { perspectiva: string; etiqueta: string }

interface Ctx {
  D: Tablero
  vista: Vista
  setVista: (v: Vista) => void
  cargando: boolean
  IND: Record<string, Indicador>
  COB: Record<string, ObjetivoCobit>
  filtros: Filtros
  setFiltros: (f: Filtros) => void
  pasaFiltros: (i: Indicador) => boolean
  abrirIndicador: (id: string) => void
  /** Panel de una brecha: área DAMA, pilar de IA, objetivo COBIT, riesgo o acción del plan (?det=tipo:id). */
  abrirDetalle: (tipo: TipoDetalle, id: string) => void
}

export type TipoDetalle = 'area' | 'pilar' | 'cobit' | 'riesgo' | 'accion'

const TableroCtx = createContext<Ctx | null>(null)

export function ProveedorTablero({ D, setVista, cargando = false, children }: { D: Tablero; setVista: (v: Vista) => void; cargando?: boolean; children: ReactNode }) {
  const [filtros, setFiltros] = useState<Filtros>({ perspectiva: '', etiqueta: '' })
  const [, setParams] = useSearchParams()
  const IND = useMemo(() => Object.fromEntries(D.indicadores.map((i) => [i.id, i])), [D])
  const COB = useMemo(() => Object.fromEntries(D.cobit.map((c) => [c.codigo, c])), [D])
  const pasaFiltros = useCallback((i: Indicador) => {
    if (filtros.etiqueta && i.estado?.etiqueta !== filtros.etiqueta) return false
    if (filtros.perspectiva) {
      const o = D.objetivos_bsc.find((x) => x.codigo === i.objetivo_bsc)
      if (!o || o.perspectiva !== filtros.perspectiva) return false
    }
    return true
  }, [filtros, D])
  const abrirIndicador = useCallback((id: string) => setParams((p) => { p.delete('det'); p.set('ind', id); return p }), [setParams])
  const abrirDetalle = useCallback((tipo: TipoDetalle, id: string) => setParams((p) => { p.delete('ind'); p.set('det', `${tipo}:${id}`); return p }), [setParams])
  return <TableroCtx.Provider value={{ D, vista: D.vista, setVista, cargando, IND, COB, filtros, setFiltros, pasaFiltros, abrirIndicador, abrirDetalle }}>{children}</TableroCtx.Provider>
}

export function useTablero(): Ctx {
  const c = useContext(TableroCtx)
  if (!c) throw new Error('useTablero fuera del proveedor')
  return c
}

// ---------- cálculos compartidos (los mismos de la v1) ----------
export const principales = (D: Tablero) => D.indicadores.filter((i) => i.principal && i.estado)
export const cuenta = (l: Indicador[], s: Semaforo) => l.filter((i) => i.estado?.semaforo === s).length
/** Nivel 0 a 5 de la gobernanza de IA -> franja del informe (Básico 21–40 %, Intermedio 41–60 %, Avanzado 61–80 %). */
export function franjaIA(nivel: number | null | undefined) {
  const pct = 20 * Number(nivel ?? 0)
  return pct <= 20 ? 'Inicial' : pct <= 40 ? 'Básico' : pct <= 60 ? 'Intermedio' : pct <= 80 ? 'Avanzado' : 'Óptimo'
}
export const pendientes = (D: Tablero) => D.propuestas.filter((p) => p.estado === 'pendiente')
export const evaluados = (D: Tablero) => D.cobit.filter((c) => c.nivel != null)
export const nivelDominio = (D: Tablero, d: string) => promedio(evaluados(D).filter((c) => c.dominio === d).map((c) => c.nivel as number))
export const objetivoDominio = (D: Tablero, d: string) => promedio(evaluados(D).filter((c) => c.dominio === d).map((c) => c.nivel_objetivo))

/** Autoevaluación: Sí = 2, Parcial = 1, No = 0. Nivel n si el porcentaje llega a (n + 1) / 7. */
export function autoevaluacion(D: Tablero) {
  const pts = D.autoevaluacion.reduce((a, x) => a + x.puntos, 0), max = D.autoevaluacion.length * 2, pct = pts / max
  let n = 0
  for (let l = 5; l >= 1; l--) if (pct >= (l + 1) / 7 && !n) n = l
  return { pts, max, pct, n, siguiente: ((n + 2) / 7) * max }
}

export function perspectivaDe(D: Tablero, i: Indicador) {
  return D.objetivos_bsc.find((o) => o.codigo === i.objetivo_bsc)?.perspectiva
}
