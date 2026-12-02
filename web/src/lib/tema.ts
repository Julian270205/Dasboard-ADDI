// Tema claro u oscuro. La fuente de verdad es la clase "dark" en <html> (index.html la pone antes de pintar para evitar
// el destello); este módulo la lee, la cambia y avisa a quien dependa de ella (las gráficas se vuelven a pintar).
import { useCallback, useLayoutEffect, useSyncExternalStore } from 'react'

export type Tema = 'claro' | 'oscuro'
const CLAVE = 'tema'

function guardado(): Tema | null {
  try {
    const v = localStorage.getItem(CLAVE)
    return v === 'claro' || v === 'oscuro' ? v : null
  } catch {
    return null
  }
}

function guardar(t: Tema) {
  try { localStorage.setItem(CLAVE, t) } catch { /* modo privado o almacenamiento bloqueado: el tema dura la sesión */ }
}

function sistema(): Tema {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
}

function aplicar(t: Tema) {
  document.documentElement.classList.toggle('dark', t === 'oscuro')
}

/** Tema que se ve ahora (la clase de <html>), no el guardado: así Exportar puede forzar el claro sin tocar la preferencia. */
function actual(): Tema {
  return document.documentElement.classList.contains('dark') ? 'oscuro' : 'claro'
}

function suscribir(avisar: () => void) {
  const obs = new MutationObserver(avisar)
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  // Sin preferencia guardada, sigue al sistema si este cambia
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  const alCambiarSistema = () => { if (!guardado()) aplicar(sistema()) }
  mq?.addEventListener('change', alCambiarSistema)
  return () => { obs.disconnect(); mq?.removeEventListener('change', alCambiarSistema) }
}

/** Tema visible, para quien solo necesita pintar con él (las gráficas). */
export function useTemaActual(): Tema {
  return useSyncExternalStore(suscribir, actual, () => 'claro')
}

/** Tema con su interruptor: lee localStorage 'tema' y, si no hay nada guardado, prefers-color-scheme. */
export function useTema() {
  const tema = useTemaActual()
  useLayoutEffect(() => { aplicar(guardado() ?? sistema()) }, [])
  const alternar = useCallback(() => {
    const t: Tema = actual() === 'oscuro' ? 'claro' : 'oscuro'
    guardar(t)
    aplicar(t)
  }, [])
  return { tema, alternar }
}

/** La exportación a PDF se ve e imprime siempre en claro; al salir vuelve el tema que había. */
export function useForzarClaro() {
  useLayoutEffect(() => {
    const habia = actual()
    aplicar('claro')
    return () => aplicar(habia)
  }, [])
}
