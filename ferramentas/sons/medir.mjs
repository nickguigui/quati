// Mede os sons no Chromium, pelo mesmo caminho do app, e falha se algum sair do combinado.
// Uso: node ferramentas/sons/medir.mjs   (precisa do `playwright`)
import { createRequire } from 'node:module'
import { ESTILOS, ondaDe, TAXA, TIPOS } from './ondas.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const navegador = await chromium.launch()
const pagina = await navegador.newPage()

/** Toca cada onda da lista no instante `em` e devolve o que sairia no alto-falante. */
const tocar = (ondas, taxa = TAXA) =>
  pagina.evaluate(async ({ ondas, taxa, TAXA }) => {
    const dura = Math.max(...ondas.map((o) => o.em + o.onda.length / TAXA))
    const saida = new OfflineAudioContext(1, Math.ceil(dura * taxa) + 480, taxa)
    for (const { em, onda } of ondas) {
      const pronto = new AudioBuffer({ length: onda.length, sampleRate: TAXA })
      pronto.copyToChannel(Float32Array.from(onda), 0)
      const fonte = new AudioBufferSourceNode(saida, { buffer: pronto })
      fonte.connect(new GainNode(saida)).connect(saida.destination)
      fonte.start(em)
    }
    return [...(await saida.startRendering()).getChannelData(0)]
  }, { ondas: ondas.map(({ em = 0, onda }) => ({ em, onda: [...onda] })), taxa, TAXA })

const db = (x) => 20 * Math.log10(x || 1e-9)
const pico = (x) => x.reduce((p, v) => Math.max(p, Math.abs(v)), 0)

/** Força em cada frequência de um trecho. Devolve o quadrado, até a metade da taxa. */
function espectro(trecho, n) {
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  trecho.forEach((x, i) => (re[i] = x))
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) [re[i], re[j]] = [re[j], re[i]]
  }
  for (let len = 2; len <= n; len <<= 1)
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < len / 2; k++) {
        const [c, s] = [Math.cos((-2 * Math.PI * k) / len), Math.sin((-2 * Math.PI * k) / len)]
        const [a, b] = [i + k, i + k + len / 2]
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c]
        ;[re[b], im[b], re[a], im[a]] = [re[a] - x, im[a] - y, re[a] + x, im[a] + y]
      }
  return Array.from({ length: n / 2 }, (_, k) => re[k] ** 2 + im[k] ** 2)
}

/** A curva A, de medidor de barulho. É outra conta que não a do app, de propósito: uma confere a outra. */
const curvaA = (f) => {
  const q = f * f
  return (1.2589 * 12194 ** 2 * q * q) / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2))
}
const N = 8192
/** O trecho de 100 ms mais alto, em dB(A). */
function volume(x) {
  const janela = TAXA / 10
  let maior = 0
  for (let i = 0; i === 0 || i + janela <= x.length; i += TAXA / 100) {
    const e = espectro(x.slice(i, i + janela), N)
    maior = Math.max(maior, e.reduce((s, v, k) => s + v * curvaA((k * TAXA) / N) ** 2, 0))
  }
  return db(Math.sqrt((2 * maior) / N / janela))
}

/** Como o som muda no tempo: a cada 10 ms, a força em 24 faixas, das graves às agudas. */
function retrato(x) {
  const passo = TAXA / 100
  const quadros = []
  for (let i = 0; i < TAXA * 0.45; i += passo) {
    const e = espectro(x.slice(i, i + passo * 2), 1024)
    const faixas = new Float64Array(24)
    e.forEach((v, k) => {
      const f = (k * TAXA) / 1024
      if (f >= 150 && f < 12_000) faixas[Math.floor((24 * Math.log(f / 150)) / Math.log(80))] += v
    })
    quadros.push(...faixas)
  }
  const teto = Math.max(...quadros)
  return quadros.map((v) => Math.max(0, 40 + 10 * Math.log10(v / teto + 1e-12)))
}
/** 1: iguais. 0: nada em comum. */
const parecidos = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0) / Math.sqrt(a.reduce((s, v) => s + v * v, 0) * b.reduce((s, v) => s + v * v, 0))
const brilho = (x) => {
  const e = espectro(x.slice(0, N), N)
  return e.reduce((s, v, k) => s + v * k, 0) / e.reduce((s, v) => s + v, 0) * (TAXA / N)
}

const falhas = []
const exigir = (certo, texto) => certo || falhas.push(texto)
const linhas = []
const ondas = {}
for (const estilo of ESTILOS)
  for (const tipo of TIPOS) {
    const nome = `${estilo} ${tipo}`
    const onda = ondaDe(estilo, tipo)
    const x = await tocar([{ onda }])
    const topo = pico(x)
    const [comeca, acaba] = [x.findIndex((v) => Math.abs(v) > topo / 100), x.findLastIndex((v) => Math.abs(v) > topo / 100)]
    const ate = onda.length
    const m = {
      som: nome,
      'dura (ms)': Math.round((ate / TAXA) * 1000),
      'ouve-se (ms)': Math.round(((acaba - comeca) / TAXA) * 1000),
      'atraso (ms)': +((comeca / TAXA) * 1000).toFixed(1),
      pico: +topo.toFixed(2),
      'em 44,1 kHz': +pico(await tocar([{ onda }], 44_100)).toFixed(2),
      'dB(A)': +volume(x).toFixed(1),
      // Um estalo é um salto: a primeira e a última amostra, e o último milésimo, contra o pico.
      'pontas (dB)': Math.round(db(Math.max(Math.abs(x[0]), pico(x.slice(ate - 48, ate + 1))) / topo)),
      'brilho (Hz)': Math.round(brilho(x)),
    }
    linhas.push(m)
    ondas[nome] = { x, onda, retrato: retrato(x) }
    exigir(m['dura (ms)'] <= (tipo === 'tema' ? 500 : 200), `${nome}: comprido`)
    // A troca de tema cresce aos poucos, junto com a tela.
    exigir(m['atraso (ms)'] <= (tipo === 'tema' ? 20 : 10), `${nome}: começa tarde`)
    exigir(topo <= 0.72 && m['em 44,1 kHz'] <= 0.8, `${nome}: pico alto`)
    exigir(m['pontas (dB)'] <= -40, `${nome}: estala na ponta`)
  }
console.table(linhas)

const niveis = linhas.map((l) => l['dB(A)'])
const [menor, maior] = [Math.min(...niveis), Math.max(...niveis)]
console.log(`Volume: de ${menor} a ${maior} dB(A), ${(maior - menor).toFixed(1)} dB de diferença.`)
exigir(maior - menor <= 3, 'volumes diferentes demais')

const pares = []
for (const tipo of TIPOS)
  for (const a of ESTILOS) for (const b of ESTILOS) if (a < b) pares.push([parecidos(ondas[`${a} ${tipo}`].retrato, ondas[`${b} ${tipo}`].retrato), `${tipo}: ${a} e ${b}`])
pares.sort((a, b) => b[0] - a[0])
// A régua: o mesmo som três semitons abaixo, que qualquer pessoa diz que é o mesmo.
const regua = ESTILOS.flatMap((e) => TIPOS.map((t) => {
  const { x, retrato: r } = ondas[`${e} ${t}`]
  const grave = Float64Array.from({ length: x.length }, (_, i) => x[Math.round(i * 2 ** (-3 / 12))] ?? 0)
  return parecidos(r, retrato(grave))
}))
const media = (l) => l.reduce((s, p) => s + p, 0) / l.length
console.log(`Entre estilos, o par mais parecido dá ${pares[0][0].toFixed(2)} (${pares[0][1]}); a média, ${media(pares.map(([p]) => p)).toFixed(2)}.`)
console.log(`Um som contra ele mesmo três semitons abaixo dá, em média, ${media(regua).toFixed(2)}.`)
exigir(pares[0][0] < media(regua) - 0.05, 'dois estilos soam quase iguais')

// O pior caso: os quatro sons de maior pico no mesmo instante e, como em toques de verdade, a cada 80 ms.
for (const estilo of ESTILOS) {
  const altos = TIPOS.map((t) => ondas[`${estilo} ${t}`].onda).sort((a, b) => pico(b) - pico(a)).slice(0, 4)
  const juntos = pico(await tocar(altos.map((onda) => ({ onda }))))
  const seguidos = pico(await tocar(altos.map((onda, i) => ({ onda, em: i * 0.08 }))))
  console.log(`Quatro de uma vez, ${estilo}: pico ${juntos.toFixed(2)}; a cada 80 ms, ${seguidos.toFixed(2)}.`)
  exigir(seguidos <= 1, `${estilo}: quatro seguidos estouram`)
}

await navegador.close()
if (falhas.length) {
  console.error('\nFora do combinado:\n- ' + falhas.join('\n- '))
  process.exitCode = 1
}
