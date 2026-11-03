import type { DeviceEvent, LedCommand, LedTransport } from './ledTransport'

const HEARTBEAT_MS = 2000

interface Options {
  minLatencyMs?: number
  maxLatencyMs?: number
  startPowered?: boolean
}

export function createSimulatedTransport({
  minLatencyMs = 40,
  maxLatencyMs = 180,
  startPowered = true,
}: Options = {}): LedTransport {
  const listeners = new Set<(event: DeviceEvent) => void>()
  const pending = new Set<ReturnType<typeof setTimeout>>()
  let online = false
  let bootedAt = Date.now()

  const emit = (event: DeviceEvent) => listeners.forEach((listener) => listener(event))

  function powerOn() {
    online = true
    bootedAt = Date.now()
    emit({ type: 'online' })
    beat()
  }

  function beat() {
    if (!online) return
    emit({
      type: 'heartbeat',
      rssi: -52 - Math.round(Math.random() * 12),
      uptimeS: Math.round((Date.now() - bootedAt) / 1000),
      freeHeapKb: 180 + Math.round(Math.random() * 14),
    })
  }

  const heartbeat = setInterval(beat, HEARTBEAT_MS)
  if (startPowered) queueMicrotask(powerOn)

  return {
    kind: 'simulado',
    send(command: LedCommand) {
      if (!online) return
      const latency = minLatencyMs + Math.random() * (maxLatencyMs - minLatencyMs)
      const timer = setTimeout(() => {
        pending.delete(timer)
        if (online) emit({ type: 'ack', commandId: command.id, bin: command.bin, color: command.color })
      }, latency)
      pending.add(timer)
    },
    onEvent(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close() {
      clearInterval(heartbeat)
      pending.forEach(clearTimeout)
      listeners.clear()
    },
    simulator: {
      setPower(on) {
        if (on === online) return
        if (on) {
          powerOn()
        } else {
          online = false
          emit({ type: 'offline' })
        }
      },
      triggerSensor(bin) {
        if (online) emit({ type: 'pick', bin })
      },
      readCode(code) {
        if (online) emit({ type: 'camera', code })
      },
    },
  }
}
