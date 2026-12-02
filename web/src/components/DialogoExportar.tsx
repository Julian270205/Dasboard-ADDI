import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTablero } from '../lib/tablero'
import { SelectorMes, mesesEntre } from './SelectorMes'

const OPCIONES = [
  ['general', 'General'], ['estrategia', 'Estrategia de TI'], ['datos', 'Datos'], ['seguridad', 'Seguridad'],
  ['ia', 'IA'], ['operacion', 'Operación'], ['cobit', 'COBIT'], ['simulador', 'Simulador'],
] as const

/** Elegir qué exportar: pestañas, nivel (resumen o completo) y fecha. El resultado no depende de lo abierto en pantalla. */
export default function DialogoExportar({ cerrar }: { cerrar: () => void }) {
  const { D } = useTablero()
  const navegar = useNavigate()
  const [sel, setSel] = useState<string[]>(['general'])
  const [nivel, setNivel] = useState<'resumen' | 'completo'>('completo')
  const [v, setV] = useState(D.cortes.vigente)
  const primero = useRef<HTMLInputElement>(null)
  useEffect(() => { primero.current?.focus() }, [])
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
    window.addEventListener('keydown', t)
    return () => window.removeEventListener('keydown', t)
  }, [cerrar])
  const todas = sel.length === OPCIONES.length
  const alternar = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const generar = () => {
    const orden = OPCIONES.map(([id]) => id).filter((id) => sel.includes(id))
    cerrar()
    navegar(`/exportar?p=${orden.join(',')}&nivel=${nivel}&vista=${v === D.cortes.hoy ? 'hoy' : v}`)
  }
  const radio = (activo: boolean) => `flex cursor-pointer flex-col gap-0.5 rounded-control border p-3 ${activo ? 'border-acento bg-acento-suave' : 'border-linea hover:border-tinta-3'}`
  return (
    <div className="no-imprimir fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 pt-20" role="dialog" aria-modal="true" aria-labelledby="titulo-exportar">
      <button type="button" aria-label="Cerrar" onClick={cerrar} className="fixed inset-0 cursor-default bg-black/40" />
      <div className="relative flex w-full max-w-lg flex-col gap-5 rounded-tarjeta bg-papel p-6 text-tinta shadow-flotante">
        <div className="flex items-start justify-between gap-3">
          <h2 id="titulo-exportar" className="m-0 text-lg font-semibold">Exportar a PDF</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="flex size-9 items-center justify-center rounded-control border border-linea hover:border-tinta-3">✕</button>
        </div>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 flex w-full items-center justify-between text-[13px] font-medium">
            Pestañas
            <button type="button" onClick={() => setSel(todas ? ['general'] : OPCIONES.map(([id]) => id))} className="text-xs font-normal text-acento hover:underline">{todas ? 'Solo General' : 'Todas'}</button>
          </legend>
          <div className="grid grid-cols-2 gap-1.5">
            {OPCIONES.map(([id, t], k) => (
              <label key={id} className="flex cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 text-[13.5px] hover:bg-lienzo">
                <input ref={k === 0 ? primero : undefined} type="checkbox" checked={sel.includes(id)} onChange={() => alternar(id)} />{t}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="m-0 grid grid-cols-2 gap-2 border-0 p-0">
          <legend className="mb-2 text-[13px] font-medium">Nivel de detalle</legend>
          <label className={radio(nivel === 'resumen')}><span className="flex items-center gap-2 text-[13.5px] font-medium"><input type="radio" name="nivel" checked={nivel === 'resumen'} onChange={() => setNivel('resumen')} />Resumen</span>
            <span className="text-xs text-tinta-2">Solo lo crítico de cada sección y las gráficas principales</span></label>
          <label className={radio(nivel === 'completo')}><span className="flex items-center gap-2 text-[13.5px] font-medium"><input type="radio" name="nivel" checked={nivel === 'completo'} onChange={() => setNivel('completo')} />Completo</span>
            <span className="text-xs text-tinta-2">Todo desplegado y anexo con las fichas de los indicadores en rojo</span></label>
        </fieldset>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 text-[13px] font-medium">Corte</legend>
          <SelectorMes id="exp" opciones={mesesEntre(D.cortes.hoy, D.cortes.hasta)} valor={v} marca={{ mes: D.cortes.hoy, texto: 'hoy' }} cambiar={setV} />
        </fieldset>
        <div className="flex items-center justify-end gap-2 border-t border-linea-2 pt-4">
          <span className="mr-auto text-xs text-tinta-3">{sel.length} {sel.length === 1 ? 'pestaña' : 'pestañas'}</span>
          <button type="button" onClick={cerrar} className="min-h-10 rounded-control px-3 text-[13px] text-tinta-2 hover:text-tinta">Cancelar</button>
          <button type="button" disabled={!sel.length} onClick={generar} className="min-h-10 rounded-control bg-acento px-4 text-[13px] font-semibold text-sobre-fuerte hover:bg-acento-fuerte disabled:opacity-50">Generar PDF</button>
        </div>
      </div>
    </div>
  )
}
