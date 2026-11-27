import { ledColorFor } from './device'
import type { DeviceReport, NicheFlags } from './device'

const SYNC_MS = 500

interface Options {
  size: number
  sync: (report: DeviceReport) => NicheFlags[]
  goOffline: () => void
  /** Estado inicial dos sensores; por padrão todos os nichos com produto. */
  sensors?: boolean[]
}

/**
 * ESP32 de mentira para ensaiar sem a maquete (SIMULAR_ESP32=1 no servidor).
 * Sincroniza do mesmo jeito que o firmware: manda sensores e LEDs, recebe coleta e mínimo.
 */
export function createSimulatedDevice({ size, sync, goOffline, sensors: initial }: Options) {
  const sensors = initial ? [...initial] : Array.from({ length: size }, () => true)
  let flags: NicheFlags[] = Array.from({ length: size }, () => ({ coleta: false, minimo: false }))
  let powered = true
  let bootedAt = Date.now()

  function tick() {
    if (!powered) return
    flags = sync({
      sensors: [...sensors],
      shown: sensors.map((sensor, index) => ledColorFor(sensor, flags[index])),
      rssi: -52 - Math.round(Math.random() * 12),
      uptimeS: Math.round((Date.now() - bootedAt) / 1000),
      freeHeapKb: 180 + Math.round(Math.random() * 14),
    })
  }

  const timer = setInterval(tick, SYNC_MS)

  return {
    tick,
    toggleSensor(index: number) {
      if (!powered || index < 0 || index >= size) return
      sensors[index] = !sensors[index]
      tick()
    },
    setPower(on: boolean) {
      if (on === powered) return
      powered = on
      if (on) {
        bootedAt = Date.now()
        tick()
      } else {
        goOffline()
      }
    },
    close() {
      clearInterval(timer)
    },
  }
}
