/** Uma mola com a mesma conta da Motion: duração percebida, em segundos, e quanto passa do ponto (0 a 1). */
export type Mola = { visualDuration: number; bounce: number }

/** Parte de onde está, com a velocidade que tem: por isso inverte no meio sem pulo. Devolve posição e velocidade. */
export function soltar(de: number, ate: number, velocidade: number, { visualDuration, bounce }: Mola) {
  const w = (2 * Math.PI) / (visualDuration * 1.2)
  const z = Math.min(0.999, Math.max(0.05, 1 - bounce))
  const wd = w * Math.sqrt(1 - z * z)
  const a = de - ate
  const b = (velocidade + z * w * a) / wd
  return (t: number): [number, number] => {
    const k = Math.exp(-z * w * t), c = Math.cos(wd * t), s = Math.sin(wd * t)
    return [ate + k * (a * c + b * s), k * ((b * wd - z * w * a) * c - (a * wd + z * w * b) * s)]
  }
}
