// A mesa de som: um `AudioContext`, as ondas prontas e as regras de quando tocar.

import { config } from '../estado/config'
import type { Loja } from '../estado/loja'
import type { Sons } from '../ponte/tipos'
import { abrirArquivo, type Recusa } from './arquivo'
import { ondaDe, TIPOS, type TipoDeSom } from './conjuntos'
import { TAXA } from './sintese'

export type Silencioso = Pick<Loja<{ ligado: boolean }>, 'ler' | 'ouvir'>

const MAXIMO = 4
/** Milissegundos entre dois sons do mesmo tipo. O que vem antes disso é descartado. */
const INTERVALO = 80
/** Toques seguidos, com menos que isto entre eles, soam cada vez mais baixo. */
const SEGUIDOS = 400
const MAIS_BAIXO = 0.4
/** Sem toque nem som por este tempo, a saída de áudio descansa, para não gastar bateria. */
const DESCANSO = 15_000
/** Segundos para um som sair de cena sem estalar. */
const CORTE = 0.008
/** A volta de um movimento: o menu que fecha, a chave que desliga. É o mesmo som, três semitons abaixo. */
const VOLTA = 2 ** (-3 / 12)
/** Milissegundos que a prévia espera o áudio acordar. */
const PACIENCIA = 300

const BOTAO: Record<TipoDeSom, Exclude<keyof Sons, 'volume'>> = { abas_abrir: 'abas', abas_fechar: 'abas', menus: 'menus', botoes: 'botoes', chaves: 'chaves', tema: 'tema' }
export const tipoLigado = (tipo: TipoDeSom) => config.ler().sons[BOTAO[tipo]]

type Voz = { fonte: AudioBufferSourceNode; volume: GainNode }

export function montarMesa(silencioso: Silencioso) {
  let audio: AudioContext | null = null
  let aberta = true
  let descanso = 0
  let preparo = 0
  let previa = -Infinity
  let { estilo } = config.ler()
  const doApp = new Map<TipoDeSom, AudioBuffer>()
  const daPessoa = new Map<TipoDeSom, AudioBuffer>()
  const trocas = new Map<TipoDeSom, number>()
  /** Uma por tipo, da mais antiga para a mais nova. */
  const vozes = new Map<TipoDeSom, Voz>()
  const ultimos = new Map<TipoDeSom, { quando: number; forca: number }>()

  const mudo = () => silencioso.ler().ligado || config.ler().sons.volume <= 0

  function guardar(onda: Float32Array<ArrayBuffer>) {
    const pronto = new AudioBuffer({ length: onda.length, sampleRate: TAXA })
    pronto.copyToChannel(onda, 0)
    return pronto
  }

  function original(tipo: TipoDeSom) {
    let pronto = doApp.get(tipo)
    if (!pronto) doApp.set(tipo, (pronto = guardar(ondaDe(estilo, tipo))))
    return pronto
  }

  /** Faz as ondas antes de alguém precisar, uma de cada vez, para não segurar a tela. */
  function preparar() {
    clearTimeout(preparo)
    const falta = TIPOS.find((t) => !doApp.has(t) && !daPessoa.has(t))
    if (falta) preparo = window.setTimeout(() => (original(falta), preparar()))
  }

  function acordar() {
    try {
      audio ??= new AudioContext({ latencyHint: 'interactive' })
    } catch {
      return // Aparelho sem saída de áudio.
    }
    if (audio.state !== 'running') void audio.resume().catch(() => {})
    clearTimeout(descanso)
    descanso = window.setTimeout(() => void audio?.suspend().catch(() => {}), DESCANSO)
  }

  function calar(tipo: TipoDeSom) {
    const voz = vozes.get(tipo)
    if (!voz || !audio) return
    vozes.delete(tipo)
    const { gain } = voz.volume
    gain.setValueAtTime(gain.value, audio.currentTime)
    gain.linearRampToValueAtTime(0, audio.currentTime + CORTE)
    voz.fonte.stop(audio.currentTime + CORTE)
  }
  const calarTudo = () => [...vozes.keys()].forEach(calar)

  /** Toca já, ou não toca: um som que espera chega depois da animação. */
  function soar(tipo: TipoDeSom, volta: boolean, forca: number) {
    if (audio?.state !== 'running') return false
    const meu = daPessoa.get(tipo)
    if (vozes.has(tipo)) calar(tipo)
    else if (vozes.size >= MAXIMO) calar(vozes.keys().next().value!)
    const fonte = audio.createBufferSource()
    const volume = audio.createGain()
    fonte.buffer = meu ?? original(tipo)
    if (volta && !meu) fonte.playbackRate.value = VOLTA
    // O ouvido não sente o volume em linha reta: assim, 50 parece mesmo a metade de 100.
    volume.gain.value = (config.ler().sons.volume / 100) ** 1.5 * forca
    fonte.connect(volume).connect(audio.destination)
    const voz = { fonte, volume }
    fonte.onended = () => {
      volume.disconnect()
      if (vozes.get(tipo) === voz) vozes.delete(tipo)
    }
    fonte.start()
    vozes.set(tipo, voz)
    return true
  }

  function tocar(tipo: TipoDeSom, volta = false) {
    const agora = performance.now()
    // Quem tocou em "ouvir" quer só a prévia, e não o som do botão junto.
    if (!aberta || !tipoLigado(tipo) || mudo() || agora - previa < INTERVALO) return
    const antes = ultimos.get(tipo) ?? { quando: -Infinity, forca: 1 }
    const passou = agora - antes.quando
    if (passou < INTERVALO) return
    const forca = passou < SEGUIDOS ? Math.max(MAIS_BAIXO, antes.forca * 0.8) : 1
    if (soar(tipo, volta, forca)) ultimos.set(tipo, { quando: agora, forca })
  }

  async function ouvir(tipo: TipoDeSom) {
    if (!aberta || mudo()) return false
    previa = performance.now()
    const pedida = previa
    acordar()
    if (audio && audio.state !== 'running') await audio.resume().catch(() => {})
    if (!aberta || mudo() || performance.now() - pedida > PACIENCIA) return false
    return soar(tipo, false, 1)
  }

  async function trocar(tipo: TipoDeSom, dados: ArrayBuffer | null): Promise<'ok' | Recusa> {
    const minha = (trocas.get(tipo) ?? 0) + 1
    trocas.set(tipo, minha)
    const onda = dados && (await abrirArquivo(dados))
    // Desligaram, ou escolheram outro, enquanto este abria.
    if (aberta && trocas.get(tipo) === minha) {
      if (onda instanceof Float32Array) daPessoa.set(tipo, guardar(onda))
      else daPessoa.delete(tipo)
      calar(tipo)
      preparar()
    }
    return typeof onda === 'string' ? onda : 'ok'
  }

  function conferir() {
    if (mudo()) calarTudo()
    if (estilo === config.ler().estilo) return
    estilo = config.ler().estilo
    doApp.clear()
    preparar()
  }
  const parar = [silencioso.ouvir(conferir), config.ouvir(conferir)]
  preparar()

  return {
    acordar, tocar, ouvir, trocar,
    fechar() {
      aberta = false
      parar.forEach((f) => f())
      clearTimeout(descanso)
      clearTimeout(preparo)
      vozes.clear()
      doApp.clear()
      daPessoa.clear()
      void audio?.close().catch(() => {})
      audio = null
    },
  }
}
