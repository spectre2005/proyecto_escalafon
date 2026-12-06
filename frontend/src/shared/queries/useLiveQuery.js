import { useCallback, useEffect, useSyncExternalStore } from 'react'
import api from '../../axios'
import { createQueryStore } from './queryStore'

const store = createQueryStore((url, signal) => api.get(url, { signal }).then(response => response.data))
// Cada cuánto se revisan, en segundo plano, los cambios hechos por otras personas. Lo propio no espera: toda escritura
// lanza «records-updated» (también en otras pestañas) y recarga las listas al instante; volver a la pestaña o a la
// ventana también recarga. Antes era cada segundo: unas 60 consultas por minuto por lista aunque nadie mirara.
const INTERVALO_MS = 30000
const subscriptions = new Map()

export function useLiveQuery(url, queryStore = store) {
  const subscribe = useCallback(listener => queryStore.subscribe(url, listener), [url, queryStore])
  const snapshot = useCallback(() => queryStore.snapshot(url), [url, queryStore])
  const result = useSyncExternalStore(subscribe, snapshot)
  useEffect(() => {
    let subscription = subscriptions.get(queryStore)
    if (!subscription) {
      const refreshVisible = () => {
        if (document.visibilityState === 'visible') queryStore.refreshVisible()
      }
      subscription = { count: 0, refreshVisible, interval: setInterval(refreshVisible, INTERVALO_MS) }
      subscriptions.set(queryStore, subscription)
      window.addEventListener('focus', refreshVisible)
      document.addEventListener('visibilitychange', refreshVisible)
      window.addEventListener('records-updated', queryStore.invalidate)
    }
    subscription.count++
    return () => {
      if (--subscription.count === 0) {
        const { interval, refreshVisible } = subscription
        clearInterval(interval)
        window.removeEventListener('focus', refreshVisible)
        document.removeEventListener('visibilitychange', refreshVisible)
        window.removeEventListener('records-updated', queryStore.invalidate)
        subscriptions.delete(queryStore)
      }
    }
  }, [queryStore])
  return { ...result, retry: () => queryStore.refresh(url), setData: data => queryStore.setData(url, data) }
}
