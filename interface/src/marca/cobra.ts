// A logo: uma cobra-coral enrolada em Q. A cabeça fecha o anel e descansa sobre a cauda, que é a perna do Q.
// Tudo sai de um número só, `p`: 0 são os três pontinhos do menu, 1 é a logo. Por isso dá para parar, voltar e
// passar do ponto em qualquer altura. Os ícones do app nascem de `quadro(1)`: veja `ferramentas/logo/`.

type Ponto = [number, number]
type Cor = 'anel' | 'fio'
type Ponta = 'redonda' | 'anel' | 'reta'

/** O que desenhar em um instante, em uma grade de 24. `cabeca` é um `transform`, `lingua` vai de 0 a 1, o resto são caminhos. */
export type Quadro = Record<'corpo' | 'fio' | 'anel' | 'vao' | 'corpoCima' | 'fioCima' | 'anelCima' | 'cabeca', string> & { lingua: number }

/** O vão em volta do que passa por cima. */
export const VAO = 0.7
/** A cabeça vista de cima, saindo do pescoço. */
export const CABECA = 'M-.6-2.3C.3-2.3 .7-2.75 1.9-2.75 3.5-2.75 4.7-1.6 4.7 0S3.5 2.75 1.9 2.75C.7 2.75 .3 2.3-.6 2.3Z'
/** O contorno dela sem o pescoço, que continua no corpo. */
export const VAO_DA_CABECA = 'M.9-2.55C1.2-2.7 1.5-2.75 1.9-2.75 3.5-2.75 4.7-1.6 4.7 0S3.5 2.75 1.9 2.75C1.5 2.75 1.2 2.7 .9 2.55'
export const LINGUA = 'M4 0h2.8m1.1-.9L6.8 0l1.1.9'
export const OLHOS: readonly Ponto[] = [[2.3, -1.45], [2.3, 1.45]]
export const OLHO = 0.55

const RAD = Math.PI / 180
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const entre = (v: number, de: number, ate: number) => Math.min(1, Math.max(0, (v - de) / (ate - de)))
const macio = (t: number) => t * t * (3 - 2 * t)
const n = (v: number) => (Math.round(v * 100) / 100).toString()
const par = (p: Ponto) => `${n(p[0])} ${n(p[1])}`

/** A linha do meio do corpo, da cabeça à cauda: uma volta, e dois arcos que continuam o rumo dela. */
function linha() {
  const l: Ponto[] = Array.from({ length: 181 }, (_, i) => {
    const g = lerp(44, -268, i / 180) * RAD
    return [10.7 + Math.cos(g) * 6.6, 10 + Math.sin(g) * 6.6]
  })
  let [[ax, ay], [x, y]] = l.slice(-2) as [Ponto, Ponto]
  let rumo = Math.atan2(y - ay, x - ax)
  for (const [comprimento, giro] of [[4.6, 28], [7.6, -44]] as const) {
    const k = Math.ceil(Math.abs(giro) / 3)
    for (let i = 0; i < k; i++) {
      const a = rumo + giro * RAD * ((i + 0.5) / k)
      x += (Math.cos(a) * comprimento) / k
      y += (Math.sin(a) * comprimento) / k
      l.push([x, y])
    }
    rumo += giro * RAD
  }
  return l
}
/** Largura do corpo, de 0 (cabeça) a 1: igual até afinar em cauda. */
const largura = (u: number) => 4.6 - 4.25 * entre(u, 0.7, 1) ** 2.6
/** Os anéis, em frações do corpo, cada um entre dois fios. */
const ANEIS = Array.from({ length: 5 }, (_, i) => 0.155 + i * 0.129).flatMap((m): { meio: number; metade: number; cor: Cor }[] => [
  { meio: m, metade: 0.046, cor: 'fio' },
  { meio: m, metade: 0.031, cor: 'anel' },
])
/** Até aqui, o pescoço passa por cima da cauda. */
const CIMA = 0.08
/** Quanto a cauda espera a cabeça para se enrolar. */
const ESPERA = 0.55

// Os três pontinhos.
const ALTO = 5.2
const BAIXO = 18.8
const PONTO = 3.6

function centro(x: ArrayLike<number>, y: ArrayLike<number>): Ponto {
  let a = 0
  let b = 0
  for (let i = 0; i < x.length; i++) {
    a += x[i]!
    b += y[i]!
  }
  return [a / x.length, b / x.length]
}

/** Prepara o desenho uma vez, com o comprimento e o rumo em cada ponto, e devolve quem calcula cada instante. */
export function preparar(): (p: number) => Quadro {
  const l = linha()
  const passo = [0]
  for (let i = 1; i < l.length; i++) passo.push(passo[i - 1]! + Math.hypot(l[i]![0] - l[i - 1]![0], l[i]![1] - l[i - 1]![1]))
  const total = passo.at(-1)!
  // Par, para haver um ponto bem no meio. Um passo a cada 0,75 da grade basta.
  const N = 2 * Math.round(total / 1.5)
  const pts: Ponto[] = []
  for (let i = 0, k = 0; i <= N; i++) {
    const s = (total * i) / N
    while (k < passo.length - 2 && passo[k + 1]! < s) k++
    const f = (s - passo[k]!) / (passo[k + 1]! - passo[k]!)
    pts.push([lerp(l[k]![0], l[k + 1]![0], f), lerp(l[k]![1], l[k + 1]![1], f)])
  }
  const rumo = new Float64Array(N)
  for (let i = 0; i < N; i++) {
    const a = Math.atan2(pts[i + 1]![1] - pts[i]![1], pts[i + 1]![0] - pts[i]![0])
    rumo[i] = i ? rumo[i - 1]! + Math.atan2(Math.sin(a - rumo[i - 1]!), Math.cos(a - rumo[i - 1]!)) : a
  }
  const cheio = Float64Array.from({ length: N + 1 }, (_, i) => largura(i / N))
  const meio = centro(pts.map((p) => p[0]), pts.map((p) => p[1]))
  // Reto, o corpo fica em pé. Dos dois sentidos, o que pede menos giro no meio do corpo.
  const reto = Math.PI / 2 + Math.round((rumo[N >> 1]! - Math.PI / 2) / Math.PI) * Math.PI

  const x = new Float64Array(N + 1)
  const y = new Float64Array(N + 1)
  const w = new Float64Array(N + 1)
  const t = new Float64Array(N + 1)

  /** O ponto a `lado` larguras do meio do corpo e `frente` larguras adiante, no índice `i`, que pode ser quebrado. */
  const em = (i: number, lado: number, frente = 0): Ponto => {
    const k = Math.min(N - 1, Math.max(0, Math.floor(i)))
    const f = i - k
    const g = lerp(w[k]!, w[k + 1]!, f)
    const a = lerp(t[k]!, t[k + 1]!, f)
    return [lerp(x[k]!, x[k + 1]!, f) + (Math.cos(a) * frente - Math.sin(a) * lado) * g, lerp(y[k]!, y[k + 1]!, f) + (Math.sin(a) * frente + Math.cos(a) * lado) * g]
  }
  /** Contorno de um trecho. `aberto`: só os lados e o começo, sem fechar onde o trecho continua no corpo. */
  function trecho(de: number, ate: number, comeco: Ponta, fim: Ponta, engorda = 1, aberto = false) {
    // Curvas pelo meio de cada passo: com poucos pontos, o lado sai liso até no tamanho grande.
    const lado = (indices: number[], qual: number) => {
      const c = indices.map((i) => em(i, (qual / 2) * engorda))
      let d = par(c[0]!)
      for (let i = 1; i < c.length - 1; i++) d += `Q${par(c[i]!)} ${par(i === c.length - 2 ? c[i + 1]! : [(c[i]![0] + c[i + 1]![0]) / 2, (c[i]![1] + c[i + 1]![1]) / 2])}`
      return c.length > 2 ? d : `${d}L${par(c[1]!)}`
    }
    const meios: number[] = []
    for (let i = Math.floor(de) + 1; i < ate; i++) meios.push(i)
    const ida = lado([de, ...meios, ate], 1)
    const volta = lado([ate, ...meios.reverse(), de], -1)
    const tampa = (i: number, tipo: Ponta) => {
      if (tipo === 'reta') return 'L'
      if (tipo === 'anel') return `Q${par(em(i, 0, 0.36))} `
      const r = n((w[Math.min(N, Math.round(i))]! / 2) * engorda)
      return `A${r} ${r} 0 0 0 `
    }
    if (aberto) return `M${volta}${tampa(de, comeco)}${ida}`
    return `M${ida}${tampa(ate, fim)}${volta}${tampa(de, comeco)}${par(em(de, engorda / 2))}Z`
  }

  return (p) => {
    const junta = entre(p, 0, 0.24)
    // Passar do ponto aperta um pouco a volta; antes do zero, os pontos se afastam.
    const e = p <= 0.16 ? 0 : (p - 0.16) / 0.84
    const cresce = p < 0 ? 1 + p * 0.5 : lerp(1, total / (BAIXO - ALTO), e < 1 ? e * e * (2 - e) : 1)
    const ds = ((BAIXO - ALTO) * cresce) / N
    x[0] = y[0] = 0
    for (let i = 0; i < N; i++) {
      // A volta começa na cabeça e corre pelo corpo.
      const c = e >= 1 ? 1 + (e - 1) * 0.35 : macio(entre(e * (1 + ESPERA) - (i / N) * ESPERA, 0, 1))
      const a = reto + (rumo[i]! - reto) * c
      x[i + 1] = x[i]! + Math.cos(a) * ds
      y[i + 1] = y[i]! + Math.sin(a) * ds
      t[i] = a
    }
    t[N] = t[N - 1]!
    const gordo = macio(entre(e, 0.05, 0.9))
    const c = centro(x, y)
    const chega = macio(Math.min(1, e))
    for (let i = 0; i <= N; i++) {
      w[i] = lerp(PONTO, cheio[i]!, gordo)
      x[i]! += lerp(12, meio[0], chega) - c[0]
      y[i]! += lerp(12, meio[1], chega) - c[1]
    }

    const q: Quadro = { corpo: '', fio: '', anel: '', vao: '', corpoCima: '', fioCima: '', anelCima: '', cabeca: 'scale(0)', lingua: 0 }
    if (junta < 1) {
      const h = Math.max((junta * N) / 4, 0.01)
      q.corpo = trecho(0, h, 'redonda', 'redonda') + trecho(N / 2 - h, N / 2 + h, 'redonda', 'redonda') + trecho(N - h, N, 'redonda', 'redonda')
      return q
    }
    q.corpo = trecho(0, N, 'redonda', 'redonda')
    // Os anéis abrem do meio de cada um, primeiro perto da cabeça.
    for (const { meio: m, metade, cor } of ANEIS) {
      const abre = macio(entre(e * 1.5 - m * 0.4, 0.15, 0.9))
      if (abre <= 0.02) continue
      const d = trecho((m - metade * abre) * N, (m + metade * abre) * N, 'anel', 'anel', 1.02)
      if (m - metade < CIMA) q[`${cor}Cima`] += d
      q[cor] += d
    }
    if (e > 0.45) {
      // Um pouco além do vão, para não sobrar um risco na emenda.
      q.corpoCima = trecho(0, CIMA * N + 1, 'redonda', 'reta')
      q.vao = trecho(0, CIMA * N, 'redonda', 'reta', 1, true)
    }
    const s = macio(entre(e, 0.25, 0.8)) * (e > 1 ? 1 + (e - 1) * 0.5 : 1)
    q.cabeca = `translate(${par([x[0]!, y[0]!])}) rotate(${n(t[0]! / RAD + 180)}) scale(${n(s)})`
    // A língua sai quando a mola passa do ponto, e volta quando ela assenta.
    q.lingua = entre(e, 1.004, 1.03)
    return q
  }
}
