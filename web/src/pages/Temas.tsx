import { Indicadores, LineaPronostico } from '../components/Indicadores'
import { Abanico, Brechas, SerieConPronostico, type Referencia } from '../components/Graficas'
import { Bloque, Pagina, TextoVacio, useCriticosDe, type Critico, type Forma } from '../components/Profundidad'
import { Dato, Tabla, Tarjeta } from '../components/ui'
import { fecha, mes, num } from '../lib/formato'
import { franjaIA, useTablero } from '../lib/tablero'
import { useAncla } from './comun'

const ultimo = (s: [string, number, unknown][] | null | undefined) => (s && s.length ? Number(s[s.length - 1][1]) : null)

/** Periodos mensuales entre dos 'YYYY-MM' (incluidos). */
function rangoMeses(desde: string, hasta: string) {
  const out: string[] = []
  let [a, m] = desde.split('-').map(Number)
  const [a2, m2] = hasta.split('-').map(Number)
  while (a < a2 || (a === a2 && m <= m2)) { out.push(`${a}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; a++ } }
  return out
}

/** Serie real de un indicador de evaluación (#19, #38) hasta el corte y su compromiso escalonado hasta 2030. */
function Trayectoria({ id, referencias, min, max, alto = 260 }: { id: string; referencias: Referencia[]; min?: number; max?: number; alto?: number }) {
  const { IND, D } = useTablero()
  const i = IND[id]
  if (!i) return null
  const periodos = rangoMeses('2026-06', '2030-12')
  const real = new Map((i.serie ?? []).map((p) => [p[0], +p[1]]))
  const tr = i.trayectoria ?? []
  const escalon = (p: string) => [...tr].reverse().find((t) => t[0] <= p)?.[1] ?? null
  return (
    <Abanico titulo={`${i.nombre}: valor y compromiso del plan`} periodos={periodos} historia={periodos.map((p) => real.get(p) ?? null)}
      p10={[]} p50={[]} p90={[]} escalones={{ nombre: 'Compromiso del plan', puntos: periodos.map(escalon) }}
      referencias={referencias} cursor={D.cortes.vigente} min={min} max={max} alto={alto} />
  )
}

const DATOS_CRITICOS = [
  ['Cliente (identificación y contacto)', 'Riesgo y crédito (CRO)', 'Ley 1581 de 2012', 'Scoring, asistente LLM'],
  ['Cartera e historial de pagos', 'Finanzas y regulatorio (CFO)', 'Ley 1266 de 2008', 'Scoring'],
  ['Transacciones', 'Finanzas y regulatorio (CFO)', 'Ley 1266 de 2008 · SFC', 'Scoring, antifraude'],
  ['Dispositivo y ubicación', 'Producto y analítica (CPO)', 'Ley 1581 de 2012 (autorización)', 'Scoring, antifraude'],
  ['Comercio aliado', 'Comercios (VP Comercial)', 'Contrato con el aliado', 'Antifraude'],
  ['Biometría', 'Riesgo y crédito (CRO)', 'Ley 1581 de 2012 (dato sensible)', 'Antifraude'],
]

/** Escalón vigente de una trayectoria [desde, valor] en un corte. */
const escalonEn = (t: [string, number][] | null | undefined, corte: string) => [...(t ?? [])].reverse().find((p) => p[0] <= corte)?.[1] ?? null

const IDS_DATOS = ['19', 'PI2.2', '21', '22']
const IDS_DATOS_NUEVOS = ['GD1', 'GD2', 'GD3', 'GD4', 'GD5', 'GD6']

export function Datos() {
  useAncla()
  const { D, IND, abrirIndicador, abrirDetalle } = useTablero()
  const E = D.evaluaciones.dmma
  const i22 = IND['22']
  const pendientes = E.iniciativas.filter((x) => !x.terminada)
  const comp = escalonEn(IND['19']?.trayectoria, D.cortes.vigente)
  const brechas = [...E.areas].filter((a) => a.objetivo > a.al_corte).sort((a, b) => b.peso * (b.objetivo - b.al_corte) - a.peso * (a.objetivo - a.al_corte))
  const crit: Critico[] = []
  if (comp != null && Math.round(100 * E.al_corte) < Math.round(100 * comp)) crit.push({ forma: 'rojo', texto: 'Madurez DMMA bajo el compromiso del plan', valor: `${num(E.al_corte, 2)} / ${num(comp, 2)}`, abrir: () => abrirIndicador('19') })
  else crit.push({ forma: (IND['19']?.estado?.semaforo ?? 'base') as Forma, texto: 'Madurez DMMA al corte', valor: num(E.al_corte, 2), nota: `Meta ${num(E.meta, 2)} en mar 2029 · compromiso a la fecha ${num(comp, 2)}`, abrir: () => abrirIndicador('19') })
  brechas.slice(0, 2).forEach((a) => crit.push({ clave: a.area, forma: 'amarillo', texto: `Mayor brecha ponderada: ${a.area}`, valor: `${num(a.al_corte, 2)} → ${num(a.objetivo, 2)}`, nota: `Peso ${num(100 * a.peso, 0)} % del puntaje`, abrir: () => abrirDetalle('area', a.area) }))
  const proxima = pendientes.slice().sort((a, b) => a.fin.localeCompare(b.fin))[0]
  if (proxima) crit.push({ forma: 'info', texto: `Próxima iniciativa: ${proxima.iniciativa} → ${proxima.accion}`, valor: mes(proxima.fin), nota: proxima.nombre, abrir: () => abrirDetalle('accion', proxima.accion) })
  const ind = useCriticosDe([...IDS_DATOS, ...IDS_DATOS_NUEVOS])

  return (
    <Pagina titulo="Datos" descripcion={<>Si Addi puede confiar en los datos que alimentan el crédito y los reportes a la SFC, medido con la matriz DMMA de DAMA-DMBOK2 (44 criterios, 11 áreas). Corte {mes(D.cortes.vigente)}.</>}>
      <Bloque id="datos.gobierno" ancla="gobierno" titulo="Gobierno de datos" elementos="#19"
        conclusion={`DMMA ${num(E.al_corte, 2)} de 5 frente a la meta ${num(E.meta, 2)} (mar 2029). ${pendientes.length} de ${E.iniciativas.length} iniciativas por terminar.`}
        criticos={crit} contenido="Cifras clave · 11 áreas DAMA (clic para ver cada brecha) · modelo operativo · datos críticos · hoja de ruta"
        destacado={
          <Tarjeta titulo="Trayectoria de la DMMA hacia 3,23" descripcion="Línea: valor de la evaluación trimestral. Escalones: compromiso del plan" etiqueta="Estimado">
            <Trayectoria id="19" alto={230} min={1} max={3.5} referencias={[{ valor: E.meta, texto: `Meta ${num(E.meta, 2)}` }, { valor: 3, texto: 'Nivel 3 · Definido', color: 'var(--color-tinta-3)', tipo: 'dotted' }]} />
          </Tarjeta>}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Tarjeta><Dato nombre="Madurez DMMA al corte" valor={num(E.al_corte, 2)} nota={`Línea base ${num(E.base, 2)} (${fecha(E.fecha)}), escala 0 a 5`} /></Tarjeta>
          <Tarjeta><Dato nombre="Meta del documento" valor={num(E.meta, 2)} nota="Nivel 3, Definido, en mar 2029 con el calendario maestro" /></Tarjeta>
          <Tarjeta><Dato nombre="Iniciativas por terminar" valor={`${pendientes.length} de ${E.iniciativas.length}`} nota="Cada iniciativa DMMA toma la fecha de su acción del plan" /></Tarjeta>
          <Tarjeta><Dato nombre="Criterios con brecha sin acción" valor="0" nota="Los 5 huérfanos los cubre G-01 (métricas)" /></Tarjeta>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
          <Tarjeta titulo="Madurez por área DAMA" descripcion="Promedio de los 4 criterios de cada área, ordenadas por su peso en el puntaje" etiqueta="Estimado"
            pie="Fuente: Matriz DMMA DAMA-DMBOK2 (28-nov-2026). La evidencia de la mayoría de criterios es [Supuesto]: la evaluación es de observador externo.">
            <Brechas max={5} alSeleccionar={(a) => abrirDetalle('area', a)} filas={E.areas.map((a) => ({ nombre: a.area, nota: `peso ${num(100 * a.peso, 0)} %`, base: a.base, actual: a.al_corte, objetivo: a.objetivo }))} />
          </Tarjeta>
          <div className="flex flex-col gap-4">
            <Tarjeta titulo="Modelo operativo propuesto" descripcion="Hoy solo existe la Oficina de Protección de Datos (DS-03, el único criterio en nivel 3)" etiqueta="Por levantar">
              <dl className="m-0 grid grid-cols-[130px_1fr] gap-x-3 gap-y-2 text-[13px]">
                <dt className="text-tinta-2">Comité de datos e IA</dt><dd className="m-0">Preside el CTO; CRO, DPO, Head of Data y Oficial de Cumplimiento. Aprueba políticas, prioriza la hoja de ruta y es el aprobador de APO14 (DG-01, DG-02).</dd>
                <dt className="text-tinta-2">Dueños por dominio</dt><dd className="m-0">Riesgo y crédito (CRO), Comercios (VP Comercial), Finanzas y regulatorio (CFO), Producto y analítica (CPO).</dd>
                <dt className="text-tinta-2">Custodios</dt><dd className="m-0">De negocio y técnicos, con matriz RACI: la evidencia que exige el nivel 3 de DG-01.</dd>
              </dl>
            </Tarjeta>
            <Tarjeta titulo="Datos críticos" descripcion="Base de PI2.2: cada dato con dueño, base legal y uso en modelos" etiqueta="Por levantar">
              <Tabla columnas={['Dato', 'Dueño', 'Base legal', 'Uso en IA']} minimo={520} compacta>
                {DATOS_CRITICOS.map((d) => <tr key={d[0]}>{d.map((c, k) => <td key={k} className={k ? 'text-tinta-2' : ''}>{c}</td>)}</tr>)}
              </Tabla>
            </Tarjeta>
          </div>
        </div>
        <Tarjeta titulo="Hoja de ruta DMMA con el calendario maestro" descripcion="Cada iniciativa toma la fecha de fin de la acción del plan del BSC que la cubre (equivalencias IT00x ↔ S-xx por confirmar). Clic en una fila para ver la acción." etiqueta="Estimado">
          <Tabla columnas={['Termina', 'Iniciativa DMMA', 'Acción del plan', 'Criterios que cierra', 'Suma al puntaje', 'Estado al corte']} minimo={900}>
            {E.iniciativas.map((x) => (
              <tr key={x.iniciativa + x.accion} onClick={() => abrirDetalle('accion', x.accion)} className="cursor-pointer hover:bg-lienzo">
                <td className="tnum whitespace-nowrap">{mes(x.fin)}</td>
                <td><b>{x.iniciativa}</b></td>
                <td className="max-w-xs"><b>{x.accion}</b>{x.nueva && <span className="mx-1 rounded-control border border-dashed border-acento px-1 text-[10px] text-acento">nueva</span>} <span className="text-tinta-2">{x.nombre}</span></td>
                <td className="text-xs">{x.criterios}</td>
                <td className="cifra">+{num(x.ganancia, 3)}</td>
                <td>{x.terminada ? <span className="text-verde">● Terminada</span> : <span className="text-tinta-2">○ Pendiente</span>}</td>
              </tr>
            ))}
          </Tabla>
        </Tarjeta>
      </Bloque>

      <Bloque id="datos.indicadores" ancla="indicadores" titulo="Indicadores de datos" elementos="#19 a 22 y GD1 a GD6"
        conclusion="Los cuatro del catálogo y los seis nuevos que cubren criterios DMMA sin medición (se miden desde 2027; antes salen en línea base)."
        criticos={ind.items} vacio={<TextoVacio enMeta={ind.enMeta} total={ind.total} />}
        contenido="10 tarjetas de indicador · reportes a la SFC con proyección a dic 2030">
        {i22 && (
          <Tarjeta titulo="Reportes a la SFC que cuadran" descripcion="12 meses reales y proyección a dic 2030; bajan en los cierres trimestrales" etiqueta={i22.estado?.etiqueta} elementos="#22">
            <SerieConPronostico i={i22} meses={12} alto={230} />
            <LineaPronostico i={i22} />
          </Tarjeta>
        )}
        <Indicadores ids={IDS_DATOS} />
        <h3 className="m-0 text-[15px] font-semibold">Indicadores nuevos de gobierno de datos</h3>
        <Indicadores ids={IDS_DATOS_NUEVOS} />
      </Bloque>
    </Pagina>
  )
}

const SEG_PROT = ['23', '24a', '24b', '25b', '26', 'F1.3']
const SEG_INC = ['27a', '27b', 'F1.2', 'PI1.1', 'PI1.2', 'AC2.1']

export function Seguridad() {
  useAncla()
  const { D } = useTablero()
  const prot = useCriticosDe(SEG_PROT), inc = useCriticosDe(SEG_INC)
  const corte = D.cortes.vigente
  const proximos = (D.calendario ?? []).filter((c) => c.fecha.slice(0, 7) >= corte).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const eventos: Critico[] = proximos.slice(0, 3).map((c) => ({ clave: c.fecha + c.evento, forma: 'info', texto: c.evento, valor: fecha(c.fecha), nota: c.tipo }))
  return (
    <Pagina titulo="Seguridad y privacidad" descripcion="Cifrado, accesos, derechos de los titulares (Ley 1581 de 2012 y Ley 1266 de 2008), incidentes y respaldo formal.">
      <Bloque id="seguridad.proteccion" ancla="proteccion" titulo="Protección de la información" elementos="#23 a 26"
        conclusion="Cifrado, accesos, derechos de los titulares y riesgo legal ante la SIC."
        criticos={prot.items} vacio={<TextoVacio enMeta={prot.enMeta} total={prot.total} />} contenido={`${SEG_PROT.length} tarjetas de indicador con serie y meta`}>
        <Indicadores ids={SEG_PROT} />
      </Bloque>
      <Bloque id="seguridad.incidentes" ancla="incidentes" titulo="Incidentes y respaldo formal" elementos="#27 y #28"
        conclusion="Clave por el incidente de marzo de 2026: solo entra lo público, sin cifras inventadas."
        criticos={inc.items} vacio={<TextoVacio enMeta={inc.enMeta} total={inc.total} />} contenido={`${SEG_INC.length} tarjetas de indicador con serie y meta`}>
        <Indicadores ids={SEG_INC} />
      </Bloque>
      <Bloque id="seguridad.calendario" ancla="calendario" titulo="Calendario de eventos"
        conclusion="Fechas con efecto conocido sobre la carga y los reportes (impulsor 1 del motor de negocio)."
        criticos={eventos} vacio="No hay eventos próximos en el calendario" contenido={`${(D.calendario ?? []).length} eventos con fecha, tipo y fuente`}>
        <Tarjeta pie="Pendiente del equipo: confirmar los plazos exactos de la Ley 1581 y el umbral de aviso a la SFC.">
          <Tabla columnas={['Fecha', 'Evento', 'Tipo', 'Fuente']} minimo={620} compacta>
            {(D.calendario ?? []).map((c) => (
              <tr key={c.fecha + c.evento}><td className="tnum whitespace-nowrap">{fecha(c.fecha)}</td><td>{c.evento}</td><td className="text-tinta-2">{c.tipo}</td><td className="text-xs text-tinta-2">{c.fuente}</td></tr>
            ))}
          </Tabla>
        </Tarjeta>
      </Bloque>
    </Pagina>
  )
}

const DATOS_MODELO: Record<string, string> = {
  scoring: 'Cliente, cartera, transacciones, dispositivo y ubicación',
  antifraude: 'Biometría, dispositivo, ubicación, comercio aliado',
  llm: 'Cliente (contacto) e historial de pagos',
}
const NIST_TXT = {
  Gobernar: 'Políticas, roles, comité y cultura de gestión del riesgo de IA',
  Mapear: 'Qué modelos hay, para qué, con qué datos y qué no tienen permitido',
  Medir: 'Desempeño, deriva, equidad y explicabilidad de cada modelo',
  Gestionar: 'Incidentes, apagado rápido y atención de impugnaciones',
} as const

export function IA() {
  useAncla()
  const { D, IND, abrirIndicador, abrirDetalle } = useTablero()
  const E = D.evaluaciones.ia
  const v = (id: string) => Number(IND[id]?.estado?.valor)
  const falta: string[] = []
  if (v('32') >= 0.1) falta.push('PSI ≥ 0,10')
  if (v('31') < 0.78) falta.push('AUC < 0,78')
  if (IND['33']?.estado?.semaforo !== 'verde') falta.push('correcciones fuera del rango sano')
  if (v('35') < 95) falta.push('explicación < 95 %')
  const scoring = v('32') > 0.25 || v('31') < 0.74 ? 'No' : falta.length ? 'Con condiciones' : 'Sí'
  const decision: Record<string, [string, string]> = {
    scoring: [scoring, falta.join(', ') || 'Cumple las cuatro reglas'],
    antifraude: ['Con condiciones', 'Sin métricas propias en el catálogo: falta su ficha'],
    llm: ['Con condiciones', 'En piloto: fuera del plan del scoring; su seguridad la cubre S-07'],
  }
  const color: Record<string, string> = { 'Sí': 'text-verde', 'Con condiciones': 'text-ambar', No: 'text-rojo' }
  const forma: Record<string, string> = { 'Sí': '●', 'Con condiciones': '▲', No: '■' }
  const i34 = IND['34'], i32 = IND['32']

  const comp = escalonEn(IND['38']?.trayectoria, D.cortes.vigente)
  const bajo = [...E.pilares].sort((a, b) => a.al_corte_pct - b.al_corte_pct)
  const gob: Critico[] = [
    comp != null && Math.round(100 * E.al_corte) < Math.round(100 * comp)
      ? { forma: 'rojo', texto: 'Gobernanza de IA bajo el compromiso del plan', valor: `${num(E.al_corte, 2)} / ${num(comp, 2)}`, abrir: () => abrirIndicador('38') }
      : { forma: (IND['38']?.estado?.semaforo ?? 'base') as Forma, texto: 'Gobernanza de IA al corte', valor: num(E.al_corte, 2), nota: `${franjaIA(E.al_corte)} · meta Intermedio (41 %) en sep 2028`, abrir: () => abrirIndicador('38') },
    ...bajo.slice(0, 2).map((p) => ({ clave: p.pilar, forma: 'amarillo' as Forma, texto: `Pilar más bajo: ${p.pilar}`, valor: `${num(p.al_corte_pct, 0)} %`, nota: `${p.preguntas} preguntas`, abrir: () => abrirDetalle('pilar', p.pilar) })),
    { forma: 'info', texto: 'Avanzado (61 %) depende del aviso de decisión automatizada (GIA-16, por aprobar)', nota: 'Sin él, el plan deja la evaluación en Intermedio alto (~60 %)', abrir: () => abrirDetalle('accion', 'GIA-16') },
  ]
  const mapa: Critico[] = D.modelos_ia.map((m) => {
    const [d, q] = decision[m.modelo_id] ?? ['Con condiciones', '—']
    return { clave: m.modelo_id, forma: (d === 'No' ? 'rojo' : d === 'Sí' ? 'verde' : 'amarillo') as Forma, texto: `${m.nombre}: ¿puede salir a producción? ${d}`, nota: q }
  }).filter((c) => c.forma !== 'verde')
  const medir = useCriticosDe(['31', '32', '33', '34', '35'])
  const gestionar = useCriticosDe(['36'])

  return (
    <Pagina titulo="Inteligencia artificial" descripcion={<>Organizada con las cuatro funciones del NIST AI RMF 1.0. La gobernanza de IA se mide con la evaluación formal de 29 preguntas ({fecha(E.fecha)}).</>}>
      <Bloque id="ia.gobernar" ancla="gobernar" titulo="Gobernar" elementos="#38, PI2.1 y mitigación de la evaluación de impacto" conclusion={`${NIST_TXT.Gobernar}. Al corte: ${num(E.al_corte, 2)} de 5 (${franjaIA(E.al_corte)}).`}
        criticos={gob} contenido="Cifras clave · implementación por pilar (clic para ver cada brecha) · indicadores · acciones que suben la evaluación"
        destacado={
          <Tarjeta titulo="Trayectoria de la gobernanza de IA" descripcion="Franjas del informe: Básico hasta 40 %, Intermedio 41–60 %, Avanzado 61–80 %" etiqueta="Estimado">
            <Trayectoria id="38" alto={230} min={1.5} max={3.5} referencias={[
              { valor: 2.05, texto: 'Intermedio (41 %)', color: 'var(--color-acento)', tipo: 'dotted' }, { valor: 3.05, texto: 'Avanzado (61 %)', color: 'var(--color-verde)', tipo: 'dotted' },
            ]} />
          </Tarjeta>}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Tarjeta><Dato nombre="Gobernanza de IA al corte" valor={num(E.al_corte, 2)} nota={`${franjaIA(E.al_corte)}, ${num(20 * E.al_corte, 1)} % · línea base ${num(E.base, 2)}`} /></Tarjeta>
          <Tarjeta><Dato nombre="Meta del BSC" valor="Intermedio" nota="41 % en sep 2028. El plan de gobierno de IA (GIA-01 a GIA-15) lo cruza en jun 2027" /></Tarjeta>
          <Tarjeta><Dato nombre="Con el plan completo" valor="Avanzado" nota="61 % desde jun 2028, con GIA-16 (aviso de decisión automatizada) y S-07" /></Tarjeta>
          <Tarjeta><Dato nombre="Pilar más bajo" valor={`${num(bajo[0]?.al_corte_pct, 0)} %`} nota={bajo[0]?.pilar} /></Tarjeta>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Tarjeta titulo="Implementación por pilar" descripcion="Promedio de las preguntas de cada pilar (0 a 100 %)" etiqueta="Estimado"
            pie="Agrupación de preguntas por pilar aproximada por el equipo; el informe solo trae la gráfica. El CONPES 4144 es el pilar más bajo.">
            <Brechas max={100} unidad=" %" alSeleccionar={(p) => abrirDetalle('pilar', p)} filas={E.pilares.map((p) => ({ nombre: p.pilar, nota: `${p.preguntas} preguntas`, base: p.base_pct, actual: p.al_corte_pct }))} />
          </Tarjeta>
          <div className="flex flex-col gap-4">
            <Indicadores ids={['38', 'PI2.1', 'AIA']} />
            <Tarjeta titulo="Qué sube la gobernanza de IA" descripcion="Un escalón por pregunta (0 → 25 → 50 → 100 %) en la evaluación siguiente a la acción">
              <Tabla columnas={['Acción', 'Preguntas', 'Termina']} minimo={320} compacta>
                {E.acciones.map((a) => <tr key={a.accion} onClick={() => abrirDetalle('accion', a.accion)} className="cursor-pointer hover:bg-lienzo"><td><b>{a.accion}</b> {D.plan.find((p) => p.codigo === a.accion)?.accion}</td><td className="tnum">{a.preguntas}</td><td className="tnum">{mes(a.fin)}</td></tr>)}
              </Tabla>
            </Tarjeta>
          </div>
        </div>
      </Bloque>

      <Bloque id="ia.mapear" ancla="mapear" titulo="Mapear" elementos="#29, #30 y #37" conclusion={`${NIST_TXT.Mapear}. ${D.modelos_ia.length} modelos en el inventario.`}
        criticos={mapa} vacio="Los tres modelos pueden salir a producción" contenido="Inventario de modelos: riesgo, estado, datos que usa, usos prohibidos y dueño">
        <Tarjeta etiqueta="Simulado" pie="Regla (#30): Sí si PSI < 0,10, AUC ≥ 0,78, correcciones en rango y explicación ≥ 95 %. No si PSI > 0,25 o AUC < 0,74. En otro caso, con condiciones.">
          <Tabla columnas={['Modelo', 'Riesgo', 'Estado', '¿Puede salir a producción?', 'Qué le falta', 'Datos que usa', 'Lo que no tiene permitido', 'Dueño']} minimo={1200}>
            {D.modelos_ia.map((m) => {
              const [d, q] = decision[m.modelo_id] ?? ['Con condiciones', '—']
              return (
                <tr key={m.modelo_id}>
                  <td><b>{m.nombre}</b><span className="block text-xs text-tinta-2">{m.ancla}</span></td>
                  <td>{m.riesgo}</td><td>{m.estado}{m.apagado_rapido && <span className="block text-xs text-tinta-2">Apagado rápido</span>}</td>
                  <td><b className={color[d]}><span aria-hidden="true">{forma[d]}</span> {d}</b></td>
                  <td className="text-tinta-2">{q}</td>
                  <td className="text-xs">{DATOS_MODELO[m.modelo_id] ?? '—'}</td>
                  <td><ul className="m-0 list-disc pl-4 text-xs">{m.usos_no_permitidos.split(' · ').map((u) => <li key={u}>{u}</li>)}</ul></td>
                  <td>{m.dueno}<span className="block text-xs text-tinta-2">Revisión {fecha(m.proxima_revision)}</span></td>
                </tr>
              )
            })}
          </Tabla>
        </Tarjeta>
        <Indicadores ids={['GD6']} />
      </Bloque>

      <Bloque id="ia.medir" ancla="medir" titulo="Medir" elementos="#31 a 35" conclusion={`${NIST_TXT.Medir}. Las relaciones entre indicadores (un PSI alto baja el AUC) son reglas del simulador, no hallazgos.`}
        criticos={medir.items} vacio={<TextoVacio enMeta={medir.enMeta} total={medir.total} />} contenido="5 indicadores · equidad entre grupos (cuatro quintos) · deriva del modelo (PSI) · equidad por segmento">
        <Indicadores ids={['31', '32', '33', '34', '35']} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {i34 && <Tarjeta titulo="Aprobación entre grupos (regla de los cuatro quintos)" descripcion="Razón de aprobación del grupo menos favorecido frente al más favorecido; alerta bajo 0,80" etiqueta={i34.estado?.etiqueta} elementos="#34"
            pie="La equidad se sustenta en NIST AI RMF, ALTAI, UNESCO (2022) y CONPES 4144.">
            <SerieConPronostico i={i34} meses={18} />
          </Tarjeta>}
          {i32 && <Tarjeta titulo="Cambio en los datos del modelo de crédito (PSI)" descripcion="Sobre 0,10 hay que vigilar; sobre 0,25 hay que reentrenar" etiqueta={i32.estado?.etiqueta} elementos="#32">
            <SerieConPronostico i={i32} meses={18} referencias={[{ valor: 0.25, texto: 'Reentrenar 0,25', color: 'var(--color-rojo)' }]} />
          </Tarjeta>}
        </div>
        <Tarjeta titulo="Equidad por segmento sustituto" descripcion="Sin variables protegidas: región, gama del dispositivo y tipo de comercio como sustitutos" etiqueta="Por levantar">
          <p className="m-0 text-[13px] text-tinta-2">Falta la medición real. La gama del celular solo se usaría como segmento de control de equidad, nunca como variable del modelo, y con la finalidad informada al cliente (GD6, Ley 1581).</p>
        </Tarjeta>
      </Bloque>

      <Bloque id="ia.gestionar" ancla="gestionar" titulo="Gestionar" elementos="#36" conclusion={`${NIST_TXT.Gestionar}. Para el asistente LLM aplica además el perfil de IA generativa (NIST AI 600-1).`}
        criticos={[...gestionar.items, { forma: 'info', texto: 'Decisiones impugnadas y revisadas por una persona', nota: 'Por levantar: hoy no hay dato' }]}
        contenido="Incidentes de IA · derecho a impugnar una decisión automatizada (ALTAI)">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.4fr]">
          <Indicadores ids={['36']} />
          <Tarjeta titulo="Decisiones impugnadas y revisadas por una persona" descripcion="Derecho a impugnar una decisión automatizada (ALTAI)" etiqueta="Por levantar">
            <p className="m-0 text-[13px] text-tinta-2">Se propone medir cuántas decisiones de crédito impugna el cliente, cuántas revisa una persona y en cuánto tiempo, y el uso secundario de los datos del cliente. Hoy no hay dato.</p>
          </Tarjeta>
        </div>
      </Bloque>
    </Pagina>
  )
}

const OP_PLAT = ['47', 'C1.1', '48', '49', 'PI3.1', 'PI3.2']

export function Operacion() {
  useAncla()
  const { IND } = useTablero()
  const i47 = IND['47'], i48 = IND['48'], sev = ['48p1', '48p2', '48p3'].map((k) => ultimo(IND[k]?.serie))
  const plat = useCriticosDe(OP_PLAT), ent = useCriticosDe(['50', '51', '52']), cos = useCriticosDe(['53', '54', '55a']), eq = useCriticosDe(['AC1.2', 'AC1.1', '57'])
  return (
    <Pagina titulo="Operación y costo" descripcion="Más carga y más cambios traen más incidentes; procesos más maduros los hacen menos y más cortos.">
      <Bloque id="operacion.plataforma" ancla="plataforma" titulo="Plataforma y continuidad" elementos="#47 a 49"
        conclusion={`Disponibilidad ${num(IND['47']?.estado?.valor)} % · incidentes del mes P1 ${num(sev[0], 0)}, P2 ${num(sev[1], 0)}, P3 ${num(sev[2], 0)}.`}
        criticos={plat.items} vacio={<TextoVacio enMeta={plat.enMeta} total={plat.total} />} contenido="6 indicadores · disponibilidad mes a mes · incidentes por gravedad">
        <Indicadores ids={OP_PLAT} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {i47 && <Tarjeta titulo="Disponibilidad de la plataforma" descripcion="Historia y proyección a dic 2030" etiqueta="Simulado" elementos="#47">
            <SerieConPronostico i={i47} meses={24} />
          </Tarjeta>}
          {i48 && <Tarjeta titulo="Incidentes del mes por gravedad" descripcion="P1 más de 60 minutos, P2 de 20 a 60, P3 menos de 20" etiqueta="Simulado" elementos="#48">
            <div className="grid grid-cols-3 gap-3">{['P1', 'P2', 'P3'].map((p, k) => <div key={p}><span className="cifra block text-[30px] font-semibold leading-none">{num(sev[k], 0)}</span><span className="text-xs text-tinta-2">{p}</span></div>)}</div>
            <SerieConPronostico i={i48} meses={24} alto={190} />
          </Tarjeta>}
        </div>
      </Bloque>
      <Bloque id="operacion.entrega" ancla="entrega" titulo="Entrega" elementos="#50 a 52" conclusion="Métricas DORA como referencia."
        criticos={ent.items} vacio={<TextoVacio enMeta={ent.enMeta} total={ent.total} />} contenido="3 indicadores DORA con serie y meta">
        <Indicadores ids={['50', '51', '52']} />
      </Bloque>
      <Bloque id="operacion.costo" ancla="costo" titulo="Costo" elementos="#53 a 55" conclusion="Índice 100 = promedio de 2026, sin cifras en pesos."
        criticos={cos.items} vacio={<TextoVacio enMeta={cos.enMeta} total={cos.total} />} contenido="Costo real frente a presupuesto · 3 indicadores">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_1fr]">
          <Tarjeta titulo="Costo de nube y TI frente al presupuesto" descripcion="Desvío real contra presupuesto, con proyección a dic 2030. 60 % fijo y 40 % variable con el volumen; la campaña de noviembre suma 10 %" etiqueta="Simulado" elementos="#53">
            {IND['53'] && <SerieConPronostico i={IND['53']} meses={24} />}
          </Tarjeta>
          <Indicadores ids={['53', '54', '55a']} />
        </div>
      </Bloque>
      <Bloque id="operacion.equipo" ancla="equipo" titulo="Equipo" elementos="#56 y #57"
        conclusion={<>Indicadores AC1.1 y AC1.2 del BSC. Plantilla de TI simulada: {num(ultimo(IND['56p']?.serie), 0)} personas (S4: 100 en noviembre de 2026).</>}
        criticos={eq.items} vacio={<TextoVacio enMeta={eq.enMeta} total={eq.total} />} contenido="3 indicadores de talento">
        <Indicadores ids={['AC1.2', 'AC1.1', '57']} />
      </Bloque>
    </Pagina>
  )
}
