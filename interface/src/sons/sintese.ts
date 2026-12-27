// Faz a onda de cada som com contas, sem arquivo de áudio. Não usa nada do navegador: o app, os testes e
// `ferramentas/sons/` fazem exatamente a mesma onda.

/** Quase todo celular e computador trabalha nesta taxa. Nos outros, o motor converte ao tocar. */
export const TAXA = 48_000

/** Quantas vezes o tom da nota, com que força, e quanto da queda dela. */
export type Parcial = [vezes: number, forca: number, queda: number]

export type Nota = {
  /** Quando começa. Todos os tempos são em segundos. */
  em?: number
  /** Em hertz. Com dois, escorrega do primeiro para o segundo. */
  tom: number | [de: number, ate: number]
  /** Em quanto tempo cai para um terço da força. */
  queda: number
  ataque?: number
  /** Corta a nota aqui, como um botão de videogame antigo que é solto. */
  corta?: number
  forca?: number
  /** Em vez do timbre do conjunto, um sopro em volta do tom. Quanto maior o número, mais estreito. */
  sopro?: number
}
export type Receita = { dura: number; notas: Nota[] }

/** Volume percebido e pico de todo som, com o volume do app em 100. */
const NIVEL = 0.085
const PICO = 0.7
/** O ouvido junta o que chega neste tempo: um toque de 10 ms precisa de mais força que um de 100 ms. */
const JANELA = 0.1
/** O alto-falante do celular e o ouvido quase não ligam para o que fica abaixo disto. */
const GRAVE = 500

const suave = (x: number) => (x >= 1 ? 1 : x <= 0 ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * x))

export function fazerOnda({ dura, notas }: Receita, timbre: readonly Parcial[]): Float32Array<ArrayBuffer> {
  const onda = new Float32Array(Math.round(dura * TAXA))
  for (const nota of notas) (nota.sopro ? somarSopro : somarTom)(onda, nota, timbre)
  return acabar(onda)
}

/** O caminho da nota: `f` recebe a posição na onda, o tom e a força de cada momento. */
function percorrer(onda: Float32Array, { em = 0, tom, queda, ataque = 0.002, corta = Infinity, forca = 1 }: Nota, f: (i: number, tom: number, forca: number, t: number) => void) {
  const [de, ate] = typeof tom === 'number' ? [tom, tom] : tom
  const inicio = Math.round(em * TAXA)
  const passo = Math.exp(-2 / (queda * TAXA))
  // Depois de nove quedas, a nota está 78 dB abaixo do começo: ninguém ouve, e a conta custaria o mesmo.
  const fim = Math.min(onda.length, inicio + Math.min(corta, queda * 9) * TAXA)
  let agora = de
  for (let i = inicio; i < fim; i++) {
    const t = (i - inicio) / TAXA
    agora = ate + (agora - ate) * passo
    f(i, agora, forca * suave(t / ataque) * suave((corta - t) / 0.004), t)
  }
}

function somarTom(onda: Float32Array, nota: Nota, timbre: readonly Parcial[]) {
  // Acima do que a taxa aguenta, um parcial voltaria como outro tom, desafinado.
  const maior = Math.max(...[nota.tom].flat())
  for (const [vezes, peso, encurta] of timbre.filter(([v]) => v * maior < TAXA * 0.4)) {
    let fase = 0
    percorrer(onda, nota, (i, tom, forca, t) => {
      fase += (2 * Math.PI * tom * vezes) / TAXA
      onda[i]! += forca * peso * Math.exp(-t / (nota.queda * encurta)) * Math.sin(fase)
    })
  }
}

function somarSopro(onda: Float32Array, nota: Nota) {
  // Sempre o mesmo sorteio: o som medido é o som que toca.
  let sorte = 20_261_227
  let banda = 0
  let baixo = 0
  percorrer(onda, nota, (i, tom, forca, t) => {
    sorte = Math.imul(sorte ^ (sorte >>> 15), 0x2c1b3c6d) + 0x3c6ef372
    const g = 2 * Math.sin((Math.PI * tom) / TAXA)
    baixo += g * banda
    banda += g * (sorte / 2 ** 31 - baixo - banda / nota.sopro!)
    onda[i]! += forca * Math.exp(-t / nota.queda) * banda
  })
}

/**
 * Deixa qualquer onda pronta para tocar: mesmo volume percebido, pico com folga, e pontas em zero, para não
 * estalar. Vale também para o arquivo da pessoa, que costuma vir muito mais alto que os sons do app.
 */
export function acabar(onda: Float32Array<ArrayBuffer>) {
  const janela = Math.round(JANELA * TAXA)
  const solta = Math.exp((-2 * Math.PI * GRAVE) / TAXA)
  const energia = new Float32Array(onda.length)
  let [pico, soma, maior, agudo, antes] = [0, 0, 0, 0, 0]
  for (let i = 0; i < onda.length; i++) {
    const x = onda[i]!
    pico = Math.max(pico, Math.abs(x))
    agudo = solta * (agudo + x - antes)
    antes = x
    energia[i] = agudo * agudo
    soma += energia[i]! - (i >= janela ? energia[i - janela]! : 0)
    maior = Math.max(maior, soma)
  }
  if (!pico) return onda
  const ganho = Math.min(PICO / pico, NIVEL / Math.sqrt(maior / janela))
  const [entra, sai] = [0.001 * TAXA, 0.012 * TAXA]
  for (let i = 0; i < onda.length; i++) onda[i]! *= ganho * suave(i / entra) * suave((onda.length - 1 - i) / sai)
  return onda
}
