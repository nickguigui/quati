// O MP3 da pessoa no lugar de um som do app.

import { acabar, TAXA } from './sintese'

const MAIOR = 1024 * 1024
/** Um MP3 de 5 segundos exatos sai do conversor com alguns quadros a mais. */
const MAIS_LONGO = 5.1

export type Recusa = 'grande' | 'longo' | 'ruim'

const KBPS_1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const KBPS_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
const HERTZ = [44_100, 48_000, 32_000]

/**
 * Quantos segundos o MP3 tem, somando os quadros; 0 se não for um MP3. Vem antes de abrir o áudio, porque
 * 1 MB de MP3 bem comprimido tem mais de 15 minutos e ocuparia centenas de MB depois de aberto.
 */
export function duracaoDoMp3(dados: ArrayBuffer) {
  const b = new Uint8Array(dados)
  // A etiqueta com nome, artista e capa vem antes do som.
  const temEtiqueta = b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33
  // Fora da norma, o navegador não a pula, e abriria um áudio bem maior do que o medido aqui.
  if (temEtiqueta && (b[3] === 0xff || b[4] === 0xff || (b[6]! | b[7]! | b[8]! | b[9]!) > 0x7f)) return 0
  const etiqueta = temEtiqueta ? 10 + ((b[6]! << 21) | (b[7]! << 14) | (b[8]! << 7) | b[9]!) : 0
  let segundos = 0
  for (let i = etiqueta; i + 4 <= b.length; ) {
    const versao = (b[i + 1]! >> 3) & 3
    const kbps = (versao === 3 ? KBPS_1 : KBPS_2)[b[i + 2]! >> 4]
    const base = HERTZ[(b[i + 2]! >> 2) & 3]
    const camada3 = b[i] === 0xff && b[i + 1]! >> 5 === 7 && versao !== 1 && ((b[i + 1]! >> 1) & 3) === 1
    if (!camada3 || !kbps || !base) {
      i++
      continue
    }
    const hertz = versao === 3 ? base : versao === 2 ? base / 2 : base / 4
    const amostras = versao === 3 ? 1152 : 576
    segundos += amostras / hertz
    i += Math.floor((amostras * kbps * 125) / hertz) + ((b[i + 2]! >> 1) & 1)
  }
  return segundos
}

export async function abrirArquivo(dados: ArrayBuffer): Promise<Float32Array<ArrayBuffer> | Recusa> {
  if (dados.byteLength > MAIOR) return 'grande'
  const segundos = duracaoDoMp3(dados)
  if (!segundos) return 'ruim'
  if (segundos > MAIS_LONGO) return 'longo'
  try {
    // Abre sem ligar a saída de som. A cópia é porque o motor fica com os bytes que recebe.
    const aberto = await new OfflineAudioContext(1, 1, TAXA).decodeAudioData(dados.slice(0))
    if (aberto.duration > MAIS_LONGO) return 'longo'
    const canais = Array.from({ length: aberto.numberOfChannels }, (_, c) => aberto.getChannelData(c))
    const onda = canais[0]!.map((_, i) => canais.reduce((soma, c) => soma + c[i]!, 0) / canais.length)
    const pico = onda.reduce((p, x) => Math.max(p, Math.abs(x)), 0)
    if (!pico) return 'ruim'
    // O silêncio do começo faria o som chegar depois da animação.
    return acabar(onda.slice(onda.findIndex((x) => Math.abs(x) > pico / 100)))
  } catch {
    return 'ruim'
  }
}
