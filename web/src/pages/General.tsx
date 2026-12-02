import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FilaIndicador } from '../components/Indicadores'
import { Radar } from '../components/Graficas'
import { Bloque, Pagina, useExportando, type Critico, type Forma } from '../components/Profundidad'
import { Barra, EtiquetaDato, SEMAFORO, Semaforo, Tabla, Tarjeta } from '../components/ui'
import { fecha, mes, num, promedio } from '../lib/formato'
import { usePerfilLectura } from '../lib/perfil'
import { mesesEntre, simular } from '../lib/simulacion'
import {
  LISTA_DOMINIOS, PERSPECTIVAS, autoevaluacion, cuenta, evaluados, franjaIA, nivelDominio, objetivoDominio, pendientes, perspectivaDe, principales,
  useSimuladorQuery, useTablero,
} from '../lib/tablero'

const RESUMENES = [
  { titulo: 'Datos', desc: 'Madurez DMMA, dueños y calidad', a: '/datos', ids: ['19', 'PI2.2', '21', '22'], n: '#19 a 22' },
  { titulo: 'Seguridad y privacidad', desc: 'Cifrado, incidentes y certificaciones', a: '/seguridad', ids: ['23', '27a', 'PI1.1', '25b'], n: '#23 a 28' },
  { titulo: 'Inteligencia artificial', desc: 'Crédito, antifraude, asistente y gobernanza', a: '/ia', ids: ['31', '32', '34', '38'], n: '#29 a 38' },
  { titulo: 'Plan de acción y riesgos', desc: 'Presupuesto, avance y entrega de valor', a: '/estrategia#plan', ids: ['39', '40', 'C2.1', 'AC3.2'], n: '#39 a 46' },
  { titulo: 'Operación y costo', desc: 'Plataforma, entrega y presupuesto', a: '/operacion', ids: ['47', '51', '52', '53'], n: '#47 a 57' },
]
const ESTADOS = ['verde', 'amarillo', 'rojo', 'base'] as const

/** Valor de la trayectoria del plan (todas las acciones a tiempo) en una fecha: lo que el simulador espera. */
function usePlanEn(corte: string) {
  const sim = useSimuladorQuery()
  return useMemo(() => {
    if (!sim.data) return null
    const s = sim.data, k = Math.max(0, Math.min(mesesEntre(s.mes0, corte), mesesEntre(s.mes0, s.fin_horizonte)))
    const supuestos = { probTermina: 1, variabilidad: 0, nuevas: true, n: 1 }
    const dmma = simular(s, 'dmma', supuestos), cobit = simular(s, 'cobit', supuestos)
    const enMes = (r: typeof cobit, m: string) => r.p50[mesesEntre(s.mes0, m)]
    return {
      cobitHoy: cobit.p50[k], cobitDic28: enMes(cobit, '2028-12'), cobitMeta: cobit.meta, cobitFecha: cobit.fechaMeta,
      dmmaMeta: dmma.meta, dmmaFecha: dmma.fechaMeta, compromiso19: s.trayectorias['19'] ?? [], compromiso38: s.trayectorias['38'] ?? [],
    }
  }, [sim.data, corte])
}

const escalon = (t: [string, number][], corte: string) => [...t].reverse().find((p) => p[0] <= corte)?.[1] ?? null

const PEOR: Record<string, number> = { rojo: 0, amarillo: 1, verde: 2, base: 3, gris: 4 }

export default function General() {
  const { D, IND, abrirIndicador, abrirDetalle } = useTablero()
  const navegar = useNavigate()
  const P = principales(D), ev = evaluados(D)
  const global = promedio(ev.map((c) => c.nivel as number)), objetivo = promedio(ev.map((c) => c.nivel_objetivo))
  const n1 = ev.filter((c) => c.nivel === 1).length
  const corte = D.cortes.vigente
  const plan = usePlanEn(corte)
  const E = D.evaluaciones
  const fuera = [...D.riesgos.filter((r) => r.fuera_apetito)].sort((a, b) => b.residual - a.residual)
  const comp19 = plan ? escalon(plan.compromiso19, corte) : null

  // ---- lo crítico de cada bloque ----
  const como: Critico[] = []
  if (plan && Math.round(100 * global) < Math.round(100 * plan.cobitHoy)) como.push({ forma: 'amarillo', texto: 'Capacidad COBIT por debajo de lo que el plan ya debería haber movido',
    valor: `${num(global, 2)} / ${num(plan.cobitHoy, 2)}`, nota: 'Faltan cambios de nivel por proponer o aprobar', abrir: () => navegar('/cobit#cambios') })
  if (comp19 != null && Math.round(100 * E.dmma.al_corte) < Math.round(100 * comp19)) como.push({ forma: 'rojo', texto: 'Madurez de datos bajo el compromiso del plan',
    valor: `${num(E.dmma.al_corte, 2)} / ${num(comp19, 2)}`, abrir: () => abrirIndicador('19') })
  if (cuenta(P, 'rojo')) como.push({ forma: 'rojo', texto: cuenta(P, 'rojo') === 1 ? '1 indicador fuera de meta' : `${cuenta(P, 'rojo')} indicadores fuera de meta`, valor: `${cuenta(P, 'rojo')} de ${P.length}`,
    nota: PERSPECTIVAS.map((p) => [p, cuenta(P.filter((i) => perspectivaDe(D, i) === p), 'rojo')] as const).filter(([, n]) => n).map(([p, n]) => `${p} ${n}`).join(' · '),
    abrir: () => navegar('/estrategia#bsc') })
  if (n1) como.push({ forma: 'amarillo', texto: 'Procesos COBIT en nivel 1 (incompleto)', valor: `${n1} de ${ev.length}`, abrir: () => navegar('/cobit#atencion') })

  const decision: Critico[] = [
    ...D.alertas.slice(0, 3).map((a) => ({ clave: a.indicador, forma: 'rojo' as Forma, texto: a.que_pasa, nota: `${a.responsable} · decidir antes del ${fecha(a.fecha_limite)}`, abrir: () => abrirIndicador(a.indicador) })),
    ...D.anticipadas.slice(0, Math.max(1, 4 - Math.min(3, D.alertas.length))).map((a) => ({ clave: 'p' + a.indicador, forma: 'anticipada' as Forma, texto: a.que_pasa,
      nota: `${a.responsable} · ${num(100 * a.prob_rojo_3m, 0)} % de pasar a rojo en 3 meses`, abrir: () => abrirIndicador(a.indicador) })),
  ].slice(0, 4)
  if (pendientes(D).length) decision.push({ forma: 'decision', texto: 'Cambios de nivel COBIT esperando aprobación', valor: pendientes(D).length, abrir: () => navegar('/cobit#cambios') })

  const sem = (id: string) => (IND[id]?.estado?.semaforo ?? 'gris') as Forma
  const gobierno: Critico[] = [
    { forma: sem('19'), texto: 'Madurez de datos (DMMA)', valor: num(E.dmma.al_corte, 2), nota: `Meta ${num(E.dmma.meta, 2)}${plan ? ` en ${mes(plan.dmmaFecha)}` : ''}`, abrir: () => abrirIndicador('19') },
    { forma: sem('38'), texto: 'Gobernanza de IA', valor: num(E.ia.al_corte, 2), nota: `${franjaIA(E.ia.al_corte)} · meta Intermedio en sep 2028`, abrir: () => abrirIndicador('38') },
    ...fuera.slice(0, 2).map((r) => ({ clave: r.id, forma: 'rojo' as Forma, texto: `${r.id} ${r.riesgo}`, valor: `${num(r.residual, 1)}/${r.severidad_max}`, nota: 'Fuera del apetito después de controles', abrir: () => abrirDetalle('riesgo', r.id) })),
  ]

  const temas: Critico[] = RESUMENES.map((r) => {
    const l = r.ids.map((id) => IND[id]).filter(Boolean)
    const peor = l.map((i) => i.estado?.semaforo ?? 'gris').sort((a, b) => PEOR[a] - PEOR[b])[0] ?? 'gris'
    const malos = l.filter((i) => i.estado?.semaforo === 'rojo' || i.estado?.semaforo === 'amarillo').map((i) => i.nombre)
    return { clave: r.titulo, forma: peor as Forma, texto: r.titulo, valor: `${cuenta(l, 'verde')}/${l.length}`,
      nota: malos.length ? malos.slice(0, 2).join(' · ') : 'Sin indicadores en riesgo', abrir: () => navegar(r.a) }
  }).filter((c) => c.forma === 'rojo' || c.forma === 'amarillo')

  return (
    <Pagina titulo="Resumen ejecutivo" descripcion={<>Qué tan preparada está TI para sostener a Addi como compañía de financiamiento, y dónde está el problema. Toda la pantalla está al corte de <b>{mes(corte, true)}</b>.</>}>
      <ParaTi />
      <Bloque id="general.resumen" ancla="resumen" titulo="Cómo vamos" elementos="#7, #8 y #11"
        conclusion={<>Madurez global {num(global, 2)} de 5 frente a un objetivo de {num(objetivo, 2)}; {cuenta(P, 'verde')} de {P.length} indicadores en meta.</>}
        criticos={como} vacio="La madurez va en la trayectoria del plan y no hay indicadores fuera de meta"
        contenido="Radar COBIT por dominio · autoevaluación · trayectoria de DMMA, COBIT e IA frente al compromiso"
        destacado={<div className="grid grid-cols-1 gap-4 lg:grid-cols-2"><MadurezGlobal global={global} objetivo={objetivo} plan={plan} /><SemaforosBsc /></div>}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.2fr]">
          <Tarjeta titulo="Madurez por dominio COBIT" descripcion="Nivel actual frente al nivel objetivo" etiqueta="Estimado" elementos="#8">
            <Radar ejes={LISTA_DOMINIOS} actual={LISTA_DOMINIOS.map((d) => nivelDominio(D, d))} objetivo={LISTA_DOMINIOS.map((d) => objetivoDominio(D, d))} />
          </Tarjeta>
          <Trayectorias global={global} plan={plan} />
        </div>
      </Bloque>

      <Bloque id="general.decisiones" ancla="decisiones" titulo="Qué requiere una decisión" elementos="#9 y #10"
        conclusion={`${D.alertas.length} ${D.alertas.length === 1 ? 'alerta' : 'alertas'} en rojo y ${D.anticipadas.length} ${D.anticipadas.length === 1 ? 'anticipada' : 'anticipadas'} por el pronóstico; cada una con responsable y fecha límite.`}
        criticos={decision} vacio="Sin alertas ni decisiones pendientes en este corte"
        contenido={`Tabla completa de alertas con impacto, qué decidir, responsable y fecha límite`}>
        <TablaDecisiones />
      </Bloque>

      <Bloque id="general.gobierno" ancla="gobierno" titulo="Datos, IA, riesgos y plan"
        conclusion={`${fuera.length} de ${D.riesgos.length} riesgos siguen fuera del apetito; ${D.plan.filter((a) => a.fase === 'Terminada').length} de ${D.plan.length} acciones terminadas.`}
        criticos={gobierno} contenido="Evaluaciones de datos e IA · riesgos frente al apetito · estado de las acciones del plan">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3"><TarjetaGobierno plan={plan} /><TarjetaRiesgos /><TarjetaPlan /></div>
      </Bloque>

      <Bloque id="general.temas" ancla="temas" titulo="Lo más importante por tema"
        conclusion="Solo aparecen los temas con algo en riesgo; el detalle de cada uno vive en su pestaña."
        criticos={temas} vacio="Todos los temas con sus indicadores en meta"
        contenido="Datos, seguridad, IA, plan, operación y COBIT con sus indicadores clave">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4">
          {RESUMENES.map((r) => (
            <Tarjeta key={r.titulo} titulo={r.titulo} descripcion={r.desc} elementos={r.n}
              pie={<button type="button" onClick={() => navegar(r.a)} className="font-medium text-acento hover:underline">Abrir {r.titulo.toLowerCase()}</button>}>
              <div className="flex flex-col">{r.ids.map((id) => <FilaIndicador key={id} id={id} />)}</div>
            </Tarjeta>
          ))}
          <Tarjeta titulo="Gobierno de TI con COBIT 2019" descripcion="Resumen de la pestaña COBIT" etiqueta="Estimado" elementos="#58 a 71"
            pie={<button type="button" onClick={() => navegar('/cobit')} className="font-medium text-acento hover:underline">Abrir COBIT</button>}>
            <dl className="m-0 grid grid-cols-[1fr_auto] gap-y-2 text-[13px]">
              <dt>Nivel medio de capacidad</dt><dd className="cifra m-0 font-semibold">{num(global, 2)}</dd>
              <dt>Objetivos en nivel 1</dt><dd className="cifra m-0 font-semibold">{n1} de {ev.length}</dd>
              <dt>Objetivos sin nivel evaluado</dt><dd className="cifra m-0 font-semibold">{D.cobit.length - ev.length} de {D.cobit.length}</dd>
              <dt>Cambios de nivel por aprobar</dt><dd className="cifra m-0 font-semibold">{pendientes(D).length}</dd>
            </dl>
          </Tarjeta>
        </div>
      </Bloque>
    </Pagina>
  )
}

type Plan = ReturnType<typeof usePlanEn>

/** Franja "Para ti": lo del perfil que entra a la General. Todos ven todo; esto solo prioriza. */
function ParaTi() {
  const { D, IND } = useTablero()
  const { clave, config } = usePerfilLectura()
  const exportando = useExportando()
  if (exportando) return null
  if (clave === 'lector') return (
    <div className="no-imprimir flex flex-col gap-2 rounded-tarjeta border border-acento/30 bg-acento-suave px-5 py-4 text-[13.5px]">
      <b>Cómo leer este tablero</b>
      <ol className="m-0 grid gap-1.5 pl-5 md:grid-cols-3 md:gap-6">
        <li>Cada bloque muestra afuera solo lo crítico (rojo ■, en riesgo ▲, decisión ◆). <b>Ver a profundidad</b> despliega el resto.</li>
        <li>Toda cifra, brecha, riesgo o acción abre su <b>panel de detalle</b> al hacer clic: de dónde sale, qué la mueve y quién responde.</li>
        <li>El selector <b>Corte</b> pone toda la pantalla en una fecha. Las etiquetas real, estimado y simulado dicen qué tan sólido es cada dato.</li>
      </ol>
    </div>
  )
  if (clave === 'admin') return (
    <div className="no-imprimir flex flex-wrap items-center gap-3 rounded-tarjeta border border-linea bg-papel px-5 py-3 text-[13.5px]">
      <b>Para ti · {config.nombre}</b><span className="text-tinta-2">{config.enfoque}.</span>
      <Link to="/admin" className="font-medium text-acento">Ir a Administración</Link>
    </div>
  )
  if (clave === 'cro') return <ParaTiCro nombre={config.nombre} enfoque={config.enfoque} />
  const dom = config.dominio
  const mios = dom === 'EDM' ? pendientes(D) : pendientes(D).filter((p) => p.objetivo.startsWith(dom ?? '-'))
  const indMios = principales(D).filter((i) => i.estado?.semaforo === 'rojo' && (dom === 'EDM' || (i.cobit ?? []).some((c) => c.startsWith(dom ?? '-'))))
  const riesgosMios = D.riesgos.filter((r) => r.fuera_apetito && (dom === 'EDM' || (r.proceso ?? '').startsWith(dom ?? '-')))
  const n1 = D.cobit.filter((c) => c.nivel === 1 && (dom === 'EDM' || c.dominio === dom))
  const items = [
    { n: mios.length, t: mios.length === 1 ? 'cambio de nivel por aprobar' : 'cambios de nivel por aprobar', a: '/aprobaciones' },
    { n: indMios.length, t: dom === 'EDM' ? 'indicadores en rojo' : 'indicadores de tus procesos en rojo', a: '/estrategia#bsc' },
    { n: riesgosMios.length, t: 'riesgos fuera del apetito', a: '/estrategia#riesgos' },
    { n: n1.length, t: 'procesos en nivel 1', a: '/cobit#atencion' },
  ]
  return (
    <div className="no-imprimir flex flex-wrap items-center gap-x-5 gap-y-2 rounded-tarjeta border border-acento/30 bg-acento-suave px-5 py-3 text-[13.5px]">
      <span className="flex flex-col"><b>Para ti · {config.nombre}</b><span className="text-xs text-tinta-2">{config.enfoque}</span></span>
      {items.map((x) => (
        <Link key={x.t} to={x.a} className={`flex items-baseline gap-1.5 no-underline ${x.n ? 'text-tinta' : 'text-tinta-3'}`}>
          <b className="cifra text-[18px]">{x.n}</b><span>{x.t}</span>
        </Link>
      ))}
      {indMios.length > 0 && IND[indMios[0].id] && <span className="text-xs text-tinta-2">El primero: {indMios[0].nombre}</span>}
    </div>
  )
}

/** CRO: lo del scoring y del gobierno de IA. No aprueba niveles COBIT: su instancia decide sobre modelos y reglas de corte. */
function ParaTiCro({ nombre, enfoque }: { nombre: string; enfoque: string }) {
  const { D } = useTablero()
  const ia = principales(D).filter((i) => i.pestana === 'IA')
  const rojos = ia.filter((i) => i.estado?.semaforo === 'rojo')
  const anticipadas = D.anticipadas.filter((a) => ia.some((i) => i.id === a.indicador))
  const gia = D.plan.filter((a) => a.codigo.startsWith('GIA-') && !a.nueva)
  const giaListas = gia.filter((a) => a.fase === 'Terminada').length
  const E = D.evaluaciones.ia
  const items = [
    { n: rojos.length, t: rojos.length === 1 ? 'indicador de IA en rojo' : 'indicadores de IA en rojo', a: '/ia#medir' },
    { n: anticipadas.length, t: anticipadas.length === 1 ? 'alerta anticipada de IA' : 'alertas anticipadas de IA', a: '/ia#medir' },
    { n: `${giaListas}/${gia.length}`, t: 'acciones del plan de gobierno de IA terminadas', a: '/simulador' },
    { n: num(E.al_corte, 2), t: `gobernanza de IA (${franjaIA(E.al_corte)})`, a: '/ia#gobernar' },
  ]
  return (
    <div className="no-imprimir flex flex-wrap items-center gap-x-5 gap-y-2 rounded-tarjeta border border-acento/30 bg-acento-suave px-5 py-3 text-[13.5px]">
      <span className="flex flex-col"><b>Para ti · {nombre}</b><span className="text-xs text-tinta-2">{enfoque}</span></span>
      {items.map((x) => (
        <Link key={x.t} to={x.a} className={`flex items-baseline gap-1.5 no-underline ${x.n === 0 ? 'text-tinta-3' : 'text-tinta'}`}>
          <b className="cifra text-[18px]">{x.n}</b><span>{x.t}</span>
        </Link>
      ))}
      {rojos[0] && <span className="text-xs text-tinta-2">El primero: {rojos[0].nombre}</span>}
    </div>
  )
}

function MadurezGlobal({ global, objetivo, plan }: { global: number; objetivo: number; plan: Plan }) {
  const { D } = useTablero()
  const ev = evaluados(D), au = autoevaluacion(D)
  return (
    <Tarjeta titulo="Madurez global de TI" descripcion="Diagnóstico de Control (COBIT 2019), DMMA para APO14 y autoevaluación" etiqueta="Estimado" elementos="#7">
      <div className="flex items-end gap-3">
        <span className="cifra text-[56px] font-semibold leading-[0.9]">{num(global, 2)}</span>
        <span className="pb-1.5 text-[13px] text-tinta-2">de 5 · {ev.length} procesos · autoevaluación nivel {au.n}</span>
      </div>
      <Barra valor={global} max={5} meta={objetivo} etiqueta={`Madurez ${num(global, 2)} de 5; nivel objetivo ${num(objetivo, 2)}`} />
      <div className="flex justify-between text-xs text-tinta-2"><span>0</span><span>Objetivo {num(objetivo, 2)}{plan ? ` en ${mes(plan.cobitFecha)}` : ''}</span><span>5</span></div>
    </Tarjeta>
  )
}

function SemaforosBsc() {
  const { D } = useTablero()
  const P = principales(D), corte = D.cortes.vigente
  return (
    <Tarjeta titulo="Semáforos por perspectiva del BSC" descripcion={`Indicadores del BSC al corte de ${mes(corte)}`} elementos="#11">
      <div className="flex flex-col gap-3">
        {PERSPECTIVAS.map((p) => {
          const l = P.filter((i) => perspectivaDe(D, i) === p)
          const c = Object.fromEntries(ESTADOS.map((s) => [s, cuenta(l, s)])) as Record<(typeof ESTADOS)[number], number>
          return (
            <div key={p} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className="font-medium">{p}</span>
                <span className="tnum flex gap-2.5 text-xs">
                  {ESTADOS.filter((s) => s !== 'base' || c.base > 0).map((s) => <span key={s} className={SEMAFORO[s].color}><span aria-hidden="true">{SEMAFORO[s].forma}</span> {c[s]}<span className="sr-only"> {SEMAFORO[s].texto}</span></span>)}
                </span>
              </div>
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-barra bg-linea-2" aria-hidden="true">
                {ESTADOS.filter((s) => c[s] > 0).map((s) => <div key={s} className={SEMAFORO[s].fondo} style={{ flex: c[s] }} />)}
              </div>
            </div>
          )
        })}
      </div>
    </Tarjeta>
  )
}

function Trayectorias({ global, plan }: { global: number; plan: Plan }) {
  const { D } = useTablero()
  const E = D.evaluaciones, corte = D.cortes.vigente
  const navegar = useNavigate()
  return (
    <Tarjeta titulo="Trayectoria hacia las metas" descripcion="Valor al corte frente al compromiso del plan en esa fecha"
      pie={<button type="button" onClick={() => navegar('/simulador')} className="font-medium text-acento hover:underline">Abrir el simulador</button>}>
      <Tabla columnas={['Métrica', 'Al corte', 'Compromiso', 'Meta']} minimo={260} compacta>
        <tr><td>Datos · DMMA</td><td className="cifra font-semibold">{num(E.dmma.al_corte, 2)}</td>
          <td className="tnum">{plan ? num(escalon(plan.compromiso19, corte), 2) : '…'}</td><td className="tnum">{num(E.dmma.meta, 2)} · {plan ? mes(plan.dmmaFecha) : ''}</td></tr>
        <tr><td>TI · COBIT</td><td className="cifra font-semibold">{num(global, 2)}</td>
          <td className="tnum">{plan ? num(plan.cobitHoy, 2) : '…'}</td><td className="tnum">{plan ? `${num(plan.cobitMeta, 2)} · ${mes(plan.cobitFecha)}` : '…'}</td></tr>
        <tr><td>IA · gobernanza</td><td className="cifra font-semibold">{num(E.ia.al_corte, 2)}</td>
          <td className="tnum">{plan ? num(escalon(plan.compromiso38, corte), 2) : '…'}</td><td className="tnum">Intermedio · sep 2028</td></tr>
      </Tabla>
      {plan && <p className="m-0 text-xs text-tinta-3">Con el plan y las acciones de cierre, COBIT llega a {num(plan.cobitDic28, 2)} en dic 2028 y a {num(plan.cobitMeta, 2)} en {mes(plan.cobitFecha)}. COBIT al corte es el nivel aprobado; la diferencia con el compromiso son cambios de nivel por proponer o aprobar.</p>}
    </Tarjeta>
  )
}

function TablaDecisiones() {
  const { D, abrirIndicador } = useTablero()
  return (
    <Tarjeta>
      {D.alertas.length + D.anticipadas.length === 0 ? <p className="m-0 text-sm text-tinta-2">Sin alertas en este corte.</p> : (
        <Tabla columnas={['Qué pasa', 'Impacto', 'Qué decidir', 'Responsable', 'Fecha límite', 'Dato']} minimo={900}>
          {D.alertas.map((a) => (
            <tr key={a.indicador + a.corte} onClick={() => abrirIndicador(a.indicador)} className="cursor-pointer hover:bg-lienzo">
              <td className="max-w-md"><span className="mr-1 font-semibold text-rojo" aria-hidden="true">■</span>{a.que_pasa}</td>
              <td className="text-tinta-2">{a.impacto}</td><td>{a.que_decidir}</td>
              <td className="whitespace-nowrap">{a.responsable}</td><td className="tnum whitespace-nowrap">{fecha(a.fecha_limite)}</td><td><EtiquetaDato e={a.etiqueta} /></td>
            </tr>
          ))}
          {D.anticipadas.map((a) => (
            <tr key={'p' + a.indicador} onClick={() => abrirIndicador(a.indicador)} className="cursor-pointer hover:bg-lienzo">
              <td className="max-w-md"><span className="mr-1 font-semibold text-ambar" aria-hidden="true">▲</span>{a.que_pasa}</td>
              <td className="text-tinta-2">Alerta anticipada: hoy está {a.semaforo === 'verde' ? 'en meta' : 'en riesgo'}</td>
              <td>{a.decision ?? 'Revisar antes de que pase a rojo'}</td>
              <td className="whitespace-nowrap">{a.responsable}</td><td className="tnum whitespace-nowrap text-tinta-2">próximos 3 meses</td><td><EtiquetaDato e="Pronóstico" /></td>
            </tr>
          ))}
        </Tabla>
      )}
    </Tarjeta>
  )
}

function TarjetaGobierno({ plan }: { plan: Plan }) {
  const { D, IND, abrirIndicador } = useTablero()
  const navegar = useNavigate()
  const E = D.evaluaciones
  return (
    <Tarjeta titulo="Gobierno de datos e IA" descripcion="Evaluaciones formales: DMMA (DAMA-DMBOK2) y gobernanza de IA" etiqueta="Estimado" elementos="#19 y #38"
      pie={<button type="button" onClick={() => navegar('/datos')} className="font-medium text-acento hover:underline">Abrir datos</button>}>
      <button type="button" onClick={() => abrirIndicador('19')} className="flex flex-col gap-1.5 rounded-control text-left hover:bg-lienzo">
        <span className="flex items-baseline justify-between gap-2 text-[13px]"><span>Madurez de datos (DMMA)</span>
          <span><b className="cifra text-lg">{num(E.dmma.al_corte, 2)}</b> <span className="text-xs text-tinta-2">meta {num(E.dmma.meta, 2)}{plan ? ` en ${mes(plan.dmmaFecha)}` : ''}</span></span></span>
        <Barra valor={E.dmma.al_corte} max={5} meta={E.dmma.meta} etiqueta={`DMMA ${num(E.dmma.al_corte, 2)} de 5, meta ${num(E.dmma.meta, 2)}`} />
        <span className="flex justify-between text-xs text-tinta-2"><span>Línea base {num(E.dmma.base, 2)} (28 nov 2026)</span><Semaforo s={IND['19']?.estado?.semaforo} /></span>
      </button>
      <button type="button" onClick={() => abrirIndicador('38')} className="flex flex-col gap-1.5 rounded-control border-t border-linea-2 pt-3 text-left hover:bg-lienzo">
        <span className="flex items-baseline justify-between gap-2 text-[13px]"><span>Gobernanza de IA</span>
          <span><b className="cifra text-lg">{num(E.ia.al_corte, 2)}</b> <span className="text-xs text-tinta-2">{franjaIA(E.ia.al_corte)}, {num(20 * E.ia.al_corte, 1)} %</span></span></span>
        <Barra valor={E.ia.al_corte} max={5} meta={3.05} color="bg-n3" etiqueta={`Gobernanza de IA ${num(E.ia.al_corte, 2)} de 5`} />
        <span className="flex justify-between text-xs text-tinta-2"><span>Intermedio desde 2,05 · Avanzado desde 3,05</span><Semaforo s={IND['38']?.estado?.semaforo} /></span>
      </button>
    </Tarjeta>
  )
}

function TarjetaRiesgos() {
  const { D, abrirIndicador, abrirDetalle } = useTablero()
  const navegar = useNavigate()
  const fuera = D.riesgos.filter((r) => r.fuera_apetito)
  return (
    <Tarjeta titulo="Riesgos de TI" descripcion="Severidad residual después de controles frente al apetito (S6)" etiqueta="Estimado"
      pie={<button type="button" onClick={() => navegar('/estrategia#riesgos')} className="font-medium text-acento hover:underline">Abrir riesgos</button>}>
      <div className="flex items-end gap-2"><span className="cifra text-[40px] font-semibold leading-none">{fuera.length}</span>
        <span className="pb-1 text-[13px] text-tinta-2">de {D.riesgos.length} riesgos siguen fuera del apetito</span></div>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[13px]">
        {[...fuera].sort((a, b) => b.residual - a.residual).slice(0, 4).map((r) => (
          <li key={r.id} className="flex items-start gap-2">
            <button type="button" onClick={() => abrirDetalle('riesgo', r.id)} className="flex min-w-0 flex-1 items-start gap-2 rounded-control py-1 text-left hover:bg-lienzo">
              <span className="tnum w-8 shrink-0 font-semibold">{r.id}</span><span className="min-w-0 flex-1 leading-snug">{r.riesgo}</span>
              <span className="tnum shrink-0 text-xs text-tinta-2">{num(r.residual, 1)}/{r.severidad_max}</span>
            </button>
            {r.senal && <button type="button" className="py-1" onClick={() => abrirIndicador(r.senal!)} title="Indicador de señal"><Semaforo s={r.senal_semaforo} corto /></button>}
          </li>
        ))}
      </ul>
    </Tarjeta>
  )
}

function TarjetaPlan() {
  const { D } = useTablero()
  const navegar = useNavigate()
  const fases = (f: string) => D.plan.filter((a) => a.fase === f).length
  const nuevas = D.plan.filter((a) => a.nueva)
  return (
    <Tarjeta titulo="Plan de acción" descripcion={`Estado de las ${D.plan.length} acciones a ${mes(D.cortes.vigente)}`} etiqueta="Simulado"
      pie={<button type="button" onClick={() => navegar('/estrategia#plan')} className="font-medium text-acento hover:underline">Abrir el plan</button>}>
      <div className="grid grid-cols-4 gap-2 text-center">
        {(['Terminada', 'En curso', 'No iniciada', 'Sin fechas'] as const).map((f) => (
          <div key={f} className="rounded-control bg-lienzo px-1 py-2"><b className="cifra block text-[24px] leading-none">{fases(f)}</b><span className="text-xs text-tinta-2">{f === 'No iniciada' ? 'Por iniciar' : f === 'Terminada' ? 'Terminadas' : f}</span></div>
        ))}
      </div>
      <p className="m-0 text-[13px] text-tinta-2">{nuevas.length} acciones son de la propuesta del equipo (por aprobar): {nuevas.map((a) => a.codigo).join(', ')}. Con ellas, DMMA, COBIT e IA llegan a sus metas en fecha.</p>
    </Tarjeta>
  )
}
