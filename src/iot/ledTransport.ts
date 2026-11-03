import type { LedColor } from '../domain/types'

export const LED_COLORS: Record<LedColor, { label: string; hex: string; rgb: [number, number, number] }> = {
  verde: { label: 'Verde', hex: '#36E28C', rgb: [0, 255, 80] },
  azul: { label: 'Azul', hex: '#4C8DFF', rgb: [0, 60, 255] },
  ciano: { label: 'Ciano', hex: '#2FDDEB', rgb: [0, 220, 255] },
  magenta: { label: 'Magenta', hex: '#FF58BE', rgb: [255, 0, 140] },
}

export const LED_TOPIC_COMMANDS = 'smartstock/leds/cmd'

/** Payload enviado ao ESP32. `led` é a posição do LED na fita WS2812B. */
export interface LedCommand {
  id: string
  bin: string
  led: number
  action: 'on' | 'off'
  color: LedColor | null
  rgb: [number, number, number] | null
  orderId: string | null
}

export type DeviceEvent =
  | { type: 'ack'; commandId: string; bin: string; color: LedColor | null }
  /** Sensor infravermelho do nicho detectou a retirada. O ESP32 já apagou o LED sozinho. */
  | { type: 'pick'; bin: string }
  /** ESP32-CAM leu o código de um item que está entrando no estoque. */
  | { type: 'camera'; code: string }
  | { type: 'heartbeat'; rssi: number; uptimeS: number; freeHeapKb: number }
  | { type: 'online' }
  | { type: 'offline' }

/**
 * Único caminho entre o sistema e o hardware. Hoje a implementação é simulada;
 * uma implementação MQTT ou HTTP entra aqui sem alterar as telas.
 */
export interface LedTransport {
  readonly kind: 'simulado' | 'mqtt'
  send(command: LedCommand): void
  onEvent(listener: (event: DeviceEvent) => void): () => void
  close(): void
  /** Só existe na simulação: faz o papel da mão do operador, da câmera e da tomada. */
  simulator?: {
    setPower(on: boolean): void
    triggerSensor(bin: string): void
    readCode(code: string): void
  }
}
