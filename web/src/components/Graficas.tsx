import ReactECharts from 'echarts-for-react'
import { useMemo } from 'react'
import { mes, num } from '../lib/formato'
import { useTablero } from '../lib/tablero'
import { useTemaActual } from '../lib/tema'
import type { Indicador } from '../lib/tipos'
import { mesesEntre } from './SelectorMes'

// Paleta categórica (orden fijo por dominio, nunca cíclico): para series que no son estado. Estos son los valores del
// modo claro; al pintar, cada color se cambia por el del mismo puesto en el tema visible (--serie-1 a --serie-5).
export const SERIES = ['#0068FF', '#FF7A45', '#1BAF7A', '#E39A00', '#E87BA4']
export const LINEA_PRINCIPAL = SERIES[0]

const FUENTE = 'Inter'

/** Color con opacidad a partir de un hex de 6 dígitos (las variables del tema siempre lo son). */
function alfa(hex: string, a: number) {
  const h = hex.replace('#', '')
  if (h.length !== 6) return hex
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${a})`
}

/** Colores del tema visible, leídos de las variables CSS de index.css (:root en claro, html.dark en oscuro). */
export function colores() {
  const cs = getComputedStyle(document.documentElement)
  const v = (n: string) => cs.getPropertyValue(n).trim()
  const series = [1, 2, 3, 4, 5].map((k) => v(`--serie-${k}`) || SERIES[k - 1])
  const acento = v('--acento'), oscuro = document.documentElement.classList.contains('dark')
  return {
    tinta: v('--tinta'), tinta2: v('--tinta-2'), tinta3: v('--tinta-3'), papel: v('--papel'), linea: v('--linea'), linea2: v('--linea-2'),
    acento, verde: v('--verde'), ambar: v('--ambar'), rojo: v('--rojo'), sobreFuerte: v('--sobre-fuerte'), series,
    banda: alfa(acento, Number(v('--banda-opacidad')) || 0.14),
    rangoSano: alfa(v('--verde'), oscuro ? 0.12 : 0.08),
    zonaAlerta: alfa(v('--rojo'), 0.12),
    sombra: v('--sombra'),
    /** Un color que llega por props: 'var(--color-x)' se lee del tema; uno de SERIES se cambia por el de su puesto. */
    resolver(c: string | undefined, defecto: string) {
      if (!c) return defecto
      const m = /^var\((--[\w-]+)\)$/.exec(c)
      if (m) return v(m[1]) || v(m[1].replace(/^--color-/, '--')) || defecto
      const k = SERIES.findIndex((x) => x.toLowerCase() === c.toLowerCase())
      return k >= 0 ? series[k] : c
    },
  }
}
type Colores = ReturnType<typeof colores>

/** Colores del tema visible; cambian (y la gráfica se vuelve a pintar) cuando se alterna el tema. */
function useColores(): [Colores, string] {
  const tema = useTemaActual()
  return [useMemo(() => colores(), [tema]), tema]
}

const estilos = (C: Colores) => ({
  EJE: { color: C.tinta2, fontSize: 11, fontFamily: FUENTE },
  REJILLA: { lineStyle: { color: C.linea2 } },
  TOOLTIP: {
    backgroundColor: C.papel, borderColor: C.linea, borderWidth: 1, textStyle: { color: C.tinta, fontSize: 12, fontFamily: FUENTE }, padding: [8, 10],
    extraCssText: `box-shadow: 0 8px 24px ${C.sombra}; border-radius: 6px;`,
  },
})

/**
 * Meta de un indicador en un mes, con la misma regla de addi.fn_meta: escalón de la trayectoria (#19, #38) o, si no,
 * interpolación mensual entre la meta del año anterior y la del año (hasta 2026 rige la línea base o la de 2027).
 */
export function metaEn(i: Indicador, per: string): number | null {
  if (i.sentido === 'Rango') return null
  if (i.trayectoria?.length) {
    const t = [...i.trayectoria].reverse().find((x) => x[0] <= per)
    if (t) return t[1]
  }
  const M = i.metas ?? {}
  const y = Math.min(2030, Number(per.slice(0, 4))), m = Number(per.slice(5, 7))
  const cur = M[String(y)], prev = M[String(y - 1)], m27 = M['2027']
  if (y <= 2026) return cur ?? m27 ?? null
  if (cur == null) return null
  const p = prev ?? cur
  return Math.round(100 * (p + ((cur - p) * m) / 12)) / 100
}

/**
 * Historia hasta el corte y, desde el mes siguiente hasta dic 2030, el pronóstico (si lo hay) y la meta.
 * Con hasta (p. ej. '2029-12') la gráfica termina en ese mes: historia hasta ahí y sin proyección después.
 */
export function useProyeccion(i: Indicador, mesesHistoria: number, hasta?: string) {
  const { D } = useTablero()
  const fin = hasta ?? D.cortes.hasta
  const hist = (i.serie ?? []).filter((p) => p[0].slice(0, 7) <= fin).slice(-mesesHistoria)
  const corte = hist.length ? hist[hist.length - 1][0].slice(0, 7) : D.cortes.vigente
  const [a, m] = corte.split('-').map(Number)
  const sig = `${m === 12 ? a + 1 : a}-${String((m % 12) + 1).padStart(2, '0')}`
  const futuros = sig <= fin ? mesesEntre(sig, fin) : []
  const pron = new Map((i.pronostico?.metodo !== 'plan' ? i.pronostico?.puntos ?? [] : []).map((p) => [p[0].slice(0, 7), p]))
  const periodos = [...hist.map((p) => p[0].slice(0, 7)), ...futuros]
  return { hist, futuros, pron, periodos, meta: periodos.map((p) => metaEn(i, p)) }
}

/** Mini serie: 24 meses reales, la proyección hasta dic 2030 (punteada) y la meta (gris punteada). */
export function Mini({ i, alto = 40 }: { i: Indicador; alto?: number }) {
  const { hist, futuros, pron, meta } = useProyeccion(i, 24)
  const [C] = useColores()
  const principal = C.series[0]
  if (hist.length < 2) return <div style={{ height: alto }} />
  const w = 220, vs = hist.map((x) => +x[1])
  const fut = futuros.map((p) => pron.get(p)?.[2] ?? null)
  const n = hist.length + futuros.length
  const todos = [...vs, ...fut.filter((v): v is number => v != null), ...meta.filter((v): v is number => v != null)]
  let lo = Math.min(...todos), hi = Math.max(...todos)
  if (hi === lo) { hi += 1; lo -= 1 }
  const X = (k: number) => 2 + (k * (w - 6)) / Math.max(1, n - 1)
  const Y = (v: number) => alto - 4 - ((v - lo) * (alto - 8)) / (hi - lo)
  const linea = (pts: [number, number | null][]) => pts.filter((p): p is [number, number] => p[1] != null).map(([k, v]) => `${X(k).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')
  const kc = hist.length - 1
  return (
    <svg viewBox={`0 0 ${w} ${alto}`} width="100%" height={alto} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={linea(meta.map((v, k) => [k, v]))} fill="none" stroke={C.tinta3} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      <line x1={X(kc)} x2={X(kc)} y1="0" y2={alto} stroke={C.linea} vectorEffect="non-scaling-stroke" />
      <polyline points={linea(vs.map((v, k) => [k, v]))} fill="none" stroke={principal} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      {fut.some((v) => v != null) && <polyline points={linea([[kc, vs[kc]], ...fut.map((v, k) => [kc + 1 + k, v] as [number, number | null])])} fill="none" stroke={principal} strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
      <circle cx={X(kc)} cy={Y(vs[kc])} r="3" fill={principal} />
    </svg>
  )
}

export interface SerieLinea { nombre: string; color: string; puntos: [string, number][]; discontinua?: boolean }

/** Línea con meta (constante), rango sano sombreado y tooltip. Un solo eje. */
export function Linea({ series, meta, rango, unidad = '', alto = 240, etiquetasFinales = false, titulo }: {
  series: SerieLinea[]; meta?: number | null; rango?: [number, number] | null; unidad?: string; alto?: number; etiquetasFinales?: boolean; titulo: string
}) {
  const periodos = series[0]?.puntos.map((p) => p[0]) ?? []
  const [C, tema] = useColores()
  const { EJE, REJILLA, TOOLTIP } = estilos(C)
  const opcion = {
    aria: { enabled: true, label: { description: titulo } },
    grid: { left: 8, right: etiquetasFinales ? 52 : 16, top: series.length > 1 && !etiquetasFinales ? 30 : 14, bottom: 4, containLabel: true },
    tooltip: { trigger: 'axis', ...TOOLTIP, valueFormatter: (v: number) => `${num(v)}${unidad ? ' ' + unidad : ''}` },
    legend: series.length > 1 && !etiquetasFinales ? { top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 4, textStyle: EJE } : undefined,
    xAxis: { type: 'category', data: periodos, boundaryGap: false, axisLabel: { ...EJE, formatter: (v: string) => mes(v), hideOverlap: true },
             axisLine: { lineStyle: { color: C.linea } }, axisTick: { show: false } },
    yAxis: { type: 'value', scale: true, axisLabel: { ...EJE, formatter: (v: number) => num(v, 2) }, splitLine: REJILLA },
    series: series.map((s, k) => {
      const color = C.resolver(s.color, C.series[0])
      return {
        type: 'line', name: s.nombre, data: s.puntos.map((p) => p[1]), showSymbol: false, symbolSize: 7, smooth: false,
        lineStyle: { width: 2, color, type: s.discontinua ? 'dashed' : 'solid' }, itemStyle: { color },
        endLabel: etiquetasFinales ? { show: true, formatter: s.nombre, color: C.tinta, fontSize: 11, fontFamily: FUENTE, fontWeight: 600 } : undefined,
        markLine: k === 0 && meta != null ? { symbol: 'none', silent: true, lineStyle: { color: C.tinta, type: 'dashed', width: 1 },
          label: { formatter: `Meta ${num(meta)}`, position: 'insideEndTop', color: C.tinta, fontSize: 11 }, data: [{ yAxis: meta }] } : undefined,
        markArea: k === 0 && rango ? { silent: true, itemStyle: { color: C.rangoSano }, data: [[{ yAxis: rango[0] }, { yAxis: rango[1] }]] } : undefined,
      }
    }),
  }
  return <ReactECharts key={tema} option={opcion} style={{ height: alto }} notMerge opts={{ renderer: 'svg' }} />
}

/** Radar de madurez por dominio: nivel actual contra nivel objetivo (escala 0 a 5). */
export function Radar({ ejes, actual, objetivo }: { ejes: string[]; actual: number[]; objetivo: number[] }) {
  const [C, tema] = useColores()
  const { EJE, TOOLTIP } = estilos(C)
  const opcion = {
    aria: { enabled: true, label: { description: `Madurez por dominio: ${ejes.map((e, k) => `${e} ${num(actual[k], 2)}`).join(', ')}` } },
    tooltip: { ...TOOLTIP, trigger: 'item' },
    legend: { bottom: 0, data: ['Nivel actual', 'Nivel objetivo'], icon: 'roundRect', itemWidth: 12, itemHeight: 4, textStyle: EJE },
    radar: {
      indicator: ejes.map((e, k) => ({ name: `${e}\n${num(actual[k], 2)}`, max: 5 })), radius: '64%', center: ['50%', '48%'], splitNumber: 5,
      axisName: { color: C.tinta, fontSize: 12, fontFamily: FUENTE, fontWeight: 600 },
      splitLine: { lineStyle: { color: C.linea } }, splitArea: { show: false }, axisLine: { lineStyle: { color: C.linea } },
    },
    series: [{ type: 'radar', symbolSize: 6, data: [
      { name: 'Nivel actual', value: actual, lineStyle: { width: 2, color: C.series[0] }, itemStyle: { color: C.series[0] }, areaStyle: { color: C.banda } },
      { name: 'Nivel objetivo', value: objetivo, lineStyle: { width: 1.5, type: 'dashed', color: C.tinta }, itemStyle: { color: C.tinta }, symbol: 'none' },
    ] }],
  }
  return <ReactECharts key={tema} option={opcion} style={{ height: 290 }} notMerge opts={{ renderer: 'svg' }} />
}

/** Cuadrante importancia contra desempeño (escala ISACA: 1 = muy bien). Una burbuja por combinación. */
export function Cuadrante({ celdas, alSeleccionar }: { celdas: { desempeno: number; importancia: number; codigos: string[] }[]; alSeleccionar: (c: string) => void }) {
  const [C] = useColores()
  const W = 460, H = 320, gx = (v: number) => 64 + ((v - 1) / 3) * (W - 110), gy = (v: number) => H - 54 - ((v - 3) / 2) * (H - 110)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Importancia contra desempeño de los objetivos COBIT">
      <rect x={gx(2.5)} y={gy(5) - 32} width={gx(4) - gx(2.5) + 30} height={gy(4.5) - gy(5) + 32} rx="10" fill={C.zonaAlerta} />
      <text x={gx(4) + 24} y={gy(5) - 18} textAnchor="end" fontSize="11" fill={C.rojo} fontWeight="600">Muy importante y se hace regular</text>
      {[3, 4, 5].map((v) => <g key={v}><line x1="52" x2={W - 12} y1={gy(v)} y2={gy(v)} stroke={C.linea2} /><text x="44" y={gy(v) + 4} textAnchor="end" fontSize="11" fill={C.tinta2}>{v}</text></g>)}
      {[1, 2, 3, 4].map((v) => <text key={v} x={gx(v)} y={H - 26} textAnchor="middle" fontSize="11" fill={C.tinta2}>{v}{v === 1 ? ' muy bien' : v === 4 ? ' mal' : ''}</text>)}
      <text x="14" y={H / 2 - 20} fontSize="11" fill={C.tinta2} transform={`rotate(-90 14 ${H / 2 - 20})`} textAnchor="middle">Importancia</text>
      <text x={W / 2} y={H - 6} textAnchor="middle" fontSize="11" fill={C.tinta2}>Desempeño percibido</text>
      {celdas.map((c) => {
        const alerta = c.importancia === 5 && c.desempeno >= 3, r = 10 + c.codigos.length * 1.8
        return (
          <g key={`${c.desempeno}-${c.importancia}`} className="cursor-pointer" onClick={() => alSeleccionar(c.codigos[0])}>
            <title>{`Importancia ${c.importancia}, desempeño ${c.desempeno}: ${c.codigos.join(', ')}`}</title>
            <circle cx={gx(c.desempeno)} cy={gy(c.importancia)} r={r + 2} fill={C.papel} />
            <circle cx={gx(c.desempeno)} cy={gy(c.importancia)} r={r} fill={alerta ? C.rojo : C.acento} />
            <text x={gx(c.desempeno)} y={gy(c.importancia) + 4} textAnchor="middle" fontSize="12" fontWeight="600" fill={C.sobreFuerte}>{c.codigos.length}</text>
            <text x={gx(c.desempeno)} y={gy(c.importancia) + r + 13} textAnchor="middle" fontSize="10" fill={C.tinta2}>{c.codigos.slice(0, 4).join(' ')}{c.codigos.length > 4 ? ' …' : ''}</text>
          </g>
        )
      })}
    </svg>
  )
}

export interface Referencia { valor: number; texto: string; color?: string; tipo?: 'dashed' | 'dotted' | 'solid' }

/**
 * Abanico: valor más probable (P50) con la banda de 8 de cada 10 futuros (P10 a P90). Sirve para el simulador de
 * brechas y para el pronóstico de un indicador (historia sólida + pronóstico discontinuo). Un solo eje.
 */
export function Abanico({ periodos, historia, p10, p50, p90, desde = 0, referencias = [], escalones, cursor, unidad = '', alto = 300, titulo, min, max }: {
  periodos: string[]; historia?: (number | null)[]; p10: (number | null)[]; p50: (number | null)[]; p90: (number | null)[]; desde?: number
  referencias?: Referencia[]; escalones?: { nombre: string; puntos: (number | null)[] }; cursor?: string; unidad?: string; alto?: number
  titulo: string; min?: number; max?: number
}) {
  const ancho = p90.map((v, k) => (v == null || p10[k] == null ? null : (v as number) - (p10[k] as number)))
  const fmt = (v: number) => `${num(v)}${unidad ? ' ' + unidad : ''}`
  const [C, tema] = useColores()
  const { EJE, REJILLA, TOOLTIP } = estilos(C)
  const serieHist = historia ? [{
    type: 'line', name: 'Real', data: historia, showSymbol: false, lineStyle: { width: 2, color: C.tinta }, itemStyle: { color: C.tinta }, z: 4,
  }] : []
  const opcion = {
    aria: { enabled: true, label: { description: titulo } },
    grid: { left: 8, right: 16, top: 30, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis', ...TOOLTIP,
      formatter: (ps: { seriesName: string; value: number | null; axisValue: string; dataIndex: number }[]) => {
        const k = ps[0]?.dataIndex ?? 0
        const filas = [`<b>${mes(periodos[k], true)}</b>`]
        if (historia && historia[k] != null) filas.push(`Real: ${fmt(historia[k] as number)}`)
        if (p50[k] != null && k >= desde) filas.push(`Más probable: ${fmt(p50[k] as number)}`, `8 de 10 futuros: ${fmt(p10[k] as number)} a ${fmt(p90[k] as number)}`)
        if (escalones && escalones.puntos[k] != null) filas.push(`${escalones.nombre}: ${fmt(escalones.puntos[k] as number)}`)
        return filas.join('<br/>')
      },
    },
    legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 4, textStyle: EJE,
              data: [...(historia ? ['Real'] : []), ...(p50.length ? ['Más probable'] : []), ...(escalones ? [escalones.nombre] : [])] },
    xAxis: { type: 'category', data: periodos, boundaryGap: false, axisLabel: { ...EJE, formatter: (v: string) => mes(v), hideOverlap: true },
             axisLine: { lineStyle: { color: C.linea } }, axisTick: { show: false } },
    yAxis: { type: 'value', scale: min == null, min, max, axisLabel: { ...EJE, formatter: (v: number) => num(v, 2) }, splitLine: REJILLA },
    series: [
      { type: 'line', name: 'banda-base', data: p10, stack: 'banda', symbol: 'none', lineStyle: { opacity: 0 }, silent: true, tooltip: { show: false } },
      { type: 'line', name: 'banda', data: ancho, stack: 'banda', symbol: 'none', lineStyle: { opacity: 0 }, silent: true,
        areaStyle: { color: C.banda } },
      ...serieHist,
      { type: 'line', name: 'Más probable', data: p50, showSymbol: false, lineStyle: { width: 2.5, color: C.acento, type: historia ? 'dashed' : 'solid' },
        itemStyle: { color: C.acento }, z: 5,
        markLine: { symbol: 'none', silent: true, data: [
          ...referencias.map((r) => {
            const color = C.resolver(r.color, C.rojo)
            return { yAxis: r.valor, lineStyle: { color, type: r.tipo ?? 'dashed', width: 1.5 },
              label: { formatter: r.texto, position: 'insideEndTop', color, fontSize: 11 } }
          }),
          ...(cursor ? [{ xAxis: cursor, lineStyle: { color: C.tinta, type: 'solid', width: 1 }, label: { formatter: mes(cursor), color: C.tinta, fontSize: 11 } }] : []),
        ] } },
      ...(escalones ? [{ type: 'line', name: escalones.nombre, data: escalones.puntos, step: 'end', showSymbol: false,
        lineStyle: { width: 1.5, color: C.verde, type: 'dotted' }, itemStyle: { color: C.verde } }] : []),
    ],
  }
  return <ReactECharts key={tema} option={opcion} style={{ height: alto }} notMerge opts={{ renderer: 'svg' }} />
}

/**
 * Historia de un indicador hasta el corte y su proyección hasta dic 2030: pronóstico con banda (si el indicador tiene
 * patrón) y la meta mes a mes. Los que se mueven con el plan muestran la meta que deben alcanzar.
 */
export function SerieConPronostico({ i, meses = 18, alto = 260, referencias = [], hasta }: { i: Indicador; meses?: number; alto?: number; referencias?: Referencia[]; hasta?: string }) {
  const { hist, futuros, pron, periodos, meta } = useProyeccion(i, meses, hasta)
  const nH = hist.length
  const relleno = <T,>(n: number) => Array<T | null>(n).fill(null)
  const ultimo = nH ? +hist[nH - 1][1] : null
  const hayPron = futuros.some((p) => pron.has(p))
  const conAncla = (k: 1 | 2 | 3) => [...relleno<number>(Math.max(0, nH - 1)), ultimo, ...futuros.map((p) => pron.get(p)?.[k] ?? null)]
  const refs: Referencia[] = [...referencias]
  if (i.sentido === 'Rango' && i.rango_min != null && i.rango_max != null)
    refs.push({ valor: +i.rango_min, texto: `Mínimo sano ${num(i.rango_min)}`, color: 'var(--color-verde)', tipo: 'dotted' }, { valor: +i.rango_max, texto: `Máximo sano ${num(i.rango_max)}`, color: 'var(--color-verde)', tipo: 'dotted' })
  if (i.umbral_rojo != null) refs.push({ valor: +i.umbral_rojo, texto: `Alerta ${num(i.umbral_rojo)}`, color: 'var(--color-rojo)' })
  return (
    <Abanico titulo={`${i.nombre}: historia y proyección a ${mes(periodos[periodos.length - 1] ?? '', true)}`} periodos={periodos} historia={[...hist.map((p) => +p[1]), ...relleno<number>(futuros.length)]}
      p10={hayPron ? conAncla(1) : []} p50={hayPron ? conAncla(2) : []} p90={hayPron ? conAncla(3) : []} desde={nH - 1}
      escalones={meta.some((v) => v != null) ? { nombre: 'Meta', puntos: meta } : undefined}
      referencias={refs} cursor={nH ? periodos[nH - 1] : undefined} unidad={i.unidad === '%' ? '%' : ''} alto={alto} />
  )
}

/** Barras horizontales base / al corte / objetivo para áreas o pilares (escala fija). */
export function Brechas({ filas, max, unidad = '', alSeleccionar }: {
  filas: { nombre: string; base: number; actual: number; objetivo?: number | null; nota?: string }[]; max: number; unidad?: string
  /** Si se da, cada fila es un botón que abre el panel de la brecha. */
  alSeleccionar?: (nombre: string) => void
}) {
  const pct = (v: number) => `${Math.max(0, Math.min(100, (100 * v) / max))}%`
  return (
    <div className="flex flex-col gap-1">
      {filas.map((f) => (
        <button key={f.nombre} type="button" disabled={!alSeleccionar} onClick={() => alSeleccionar?.(f.nombre)}
          className="flex flex-col gap-1 rounded-control px-1.5 py-1 text-left enabled:hover:bg-lienzo disabled:cursor-default">
          <div className="flex items-baseline justify-between gap-2 text-[13px]">
            <span className="min-w-0 truncate">{f.nombre}{f.nota && <span className="ml-1 text-xs text-tinta-3">{f.nota}</span>}</span>
            <span className="tnum shrink-0 text-xs text-tinta-2">
              <b className="text-tinta">{num(f.actual, 2)}{unidad}</b>{f.actual !== f.base && <> (base {num(f.base, 2)})</>}{f.objetivo != null && <> · objetivo {num(f.objetivo, 2)}{unidad}</>}
            </span>
          </div>
          <div role="img" aria-label={`${f.nombre}: ${num(f.actual, 2)}${unidad} de ${num(f.objetivo ?? max, 2)}`} className="relative h-2.5 rounded-barra bg-linea-2">
            <div className="absolute h-2.5 rounded-barra bg-n2 dark:bg-n3" style={{ width: pct(f.actual) }} />
            <div className="absolute h-2.5 rounded-barra bg-acento" style={{ width: pct(f.base) }} />
            {f.objetivo != null && <div className="absolute -top-1 h-4.5 w-0.5 rounded bg-tinta" style={{ left: pct(f.objetivo) }} />}
          </div>
        </button>
      ))}
      <p className="m-0 mt-2 flex flex-wrap gap-x-4 text-xs text-tinta-2">
        <span><span className="mr-1 inline-block h-2 w-3 rounded-barra bg-acento align-middle" />Línea base</span>
        <span><span className="mr-1 inline-block h-2 w-3 rounded-barra bg-n2 dark:bg-n3 align-middle" />Con las acciones terminadas al corte</span>
        <span><span className="mr-1 inline-block h-3 w-0.5 rounded bg-tinta align-middle" /> Objetivo</span>
        {alSeleccionar && <span className="no-imprimir">Haz clic en una fila para ver la brecha</span>}
      </p>
    </div>
  )
}
