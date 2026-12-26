// Três pontos que se juntam, viram um corpo e se enrolam em Q. Tudo sai de um número só, `p`:
// 0 são os pontinhos, 1 é a logo. Por isso dá para parar, voltar e passar do ponto em qualquer altura.

export type Ponto = [number, number]
/** Um anel do rabo ou da cobra, em frações do corpo. `cima`: fica na parte que passa por cima. */
export type Anel = { de: number; ate: number; cor: 'anel' | 'fio' }

export type Forma = {
  /** O desenho final, da ponta que se enrola primeiro até a outra, em uma grade de 24. */
  linha: Ponto[]
  /** Largura do corpo em cada ponto (0 a 1). */
  largura: (u: number) => number
  aneis: readonly Anel[]
  /** O trecho que passa por cima do resto, e quanto de vão ele abre. */
  cima?: { de: number; ate: number; vao: number }
  /** Em qual ponta fica a cabeça, o tamanho dela e a meia largura do pescoço. */
  cabeca?: { ponta: 0 | 1; tamanho: number; gola: number }
  /** A borda dos anéis: lisa como escama, ou em dentes, como pelo. */
  pelo?: boolean
  /** Quanto uma ponta espera a outra para se enrolar. Corpo comprido espera menos, para não varrer a tela. */
  espera?: number
}

/** O que desenhar em um instante. `cabeca` é um `transform`; o resto são caminhos. */
export type Quadro = { corpo: string; anel: string; fio: string; vao: string; corpoCima: string; anelCima: string; fioCima: string; cabeca: string; lingua: number }

/** O pelo: três tufos virados para a ponta do rabo. Lado e avanço, em frações da largura. */
const DENTES = [[0.33, 0.2], [0.17, 0.05], [0, 0.27], [-0.17, 0.05], [-0.33, 0.2]]
type Ponta = 'redonda' | 'anel' | 'reta'

const ALTO = 5.2
const BAIXO = 18.8
const PONTO = 3.6
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const entre = (v: number, de: number, ate: number) => Math.min(1, Math.max(0, (v - de) / (ate - de)))
const macio = (t: number) => t * t * (3 - 2 * t)
const n = (v: number) => (Math.round(v * 100) / 100).toString()
const par = (p: Ponto) => `${n(p[0])} ${n(p[1])}`

/** A cabeça vista de cima, saindo de um pescoço com esta meia largura. */
export const desenhoDaCabeca = (gola: number) => `M-.6-${gola}C.3-${gola} .7-2.75 1.9-2.75 3.5-2.75 4.7-1.6 4.7 0S3.5 2.75 1.9 2.75C.7 2.75 .3 ${gola}-.6 ${gola}Z`
/** O vão em volta da cabeça que descansa sobre o corpo: começa depois do pescoço. */
export const VAO_DA_CABECA = 'M.9-2.55C1.2-2.7 1.5-2.75 1.9-2.75 3.5-2.75 4.7-1.6 4.7 0S3.5 2.75 1.9 2.75C1.5 2.75 1.2 2.7 .9 2.55'

/** Prepara a forma uma vez: do desenho final ficam o comprimento e o rumo em cada ponto. */
export function preparar({ linha, largura, aneis, cima, cabeca, pelo, espera = 0.55 }: Forma) {
  const passo = [0]
  for (let i = 1; i < linha.length; i++) passo.push(passo[i - 1] + Math.hypot(linha[i][0] - linha[i - 1][0], linha[i][1] - linha[i - 1][1]))
  const total = passo[passo.length - 1]
  // Par, para haver um ponto bem no meio. Um passo a cada 0,75 da grade basta.
  const N = 2 * Math.round(total / 1.5)
  const pts: Ponto[] = []
  for (let i = 0, k = 0; i <= N; i++) {
    const s = (total * i) / N
    while (k < passo.length - 2 && passo[k + 1] < s) k++
    const t = (s - passo[k]) / (passo[k + 1] - passo[k])
    pts.push([lerp(linha[k][0], linha[k + 1][0], t), lerp(linha[k][1], linha[k + 1][1], t)])
  }
  const rumo = new Float64Array(N)
  for (let i = 0; i < N; i++) {
    let a = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0])
    if (i) a = rumo[i - 1] + Math.atan2(Math.sin(a - rumo[i - 1]), Math.cos(a - rumo[i - 1]))
    rumo[i] = a
  }
  const larg = Float64Array.from({ length: N + 1 }, (_, i) => largura(i / N))
  const meio = centro(pts.map((p) => p[0]), pts.map((p) => p[1]))
  // Reto, o corpo fica em pé. Dos dois sentidos, o que pede menos giro no meio do corpo.
  const giro = rumo[N >> 1] - Math.PI / 2
  const reto = Math.PI / 2 + Math.round(giro / Math.PI) * Math.PI

  const x = new Float64Array(N + 1), y = new Float64Array(N + 1), w = new Float64Array(N + 1), t = new Float64Array(N + 1)

  /** Contorno de um trecho. `de` e `ate` em índices, que podem ser quebrados. */
  function trecho(de: number, ate: number, comeco: Ponta, fim: Ponta, engorda = 1, aberto = false) {
    const em = (i: number, lado: number): Ponto => {
      const k = Math.min(N - 1, Math.max(0, Math.floor(i))), f = i - k
      const h = (lerp(w[k], w[k + 1], f) / 2) * lado * engorda, a = lerp(t[k], t[k + 1], f)
      return [lerp(x[k], x[k + 1], f) - Math.sin(a) * h, lerp(y[k], y[k + 1], f) + Math.cos(a) * h]
    }
    // Curvas pelo meio de cada passo: com poucos pontos, o lado sai liso até no tamanho grande.
    const lado = (indices: number[], qual: number) => {
      const l = indices.map((i) => em(i, qual))
      let d = par(l[0])
      for (let i = 1; i < l.length - 1; i++) d += `Q${par(l[i])} ${par(i === l.length - 2 ? l[i + 1] : [(l[i][0] + l[i + 1][0]) / 2, (l[i][1] + l[i + 1][1]) / 2])}`
      return l.length > 2 ? d : `${d}L${par(l[1])}`
    }
    const meios: number[] = []
    for (let i = Math.floor(de) + 1; i < ate; i++) meios.push(i)
    const ida = lado([de, ...meios, ate], 1)
    const volta = lado([ate, ...meios.reverse(), de], -1)
    // A borda do anel, de um lado ao outro do corpo: um arco, ou os dentes do pelo.
    const borda = (i: number, sentido: 1 | -1) => {
      const k = Math.min(N - 1, Math.floor(i)), f = i - k, a = lerp(t[k], t[k + 1], f), larg = lerp(w[k], w[k + 1], f)
      const ponto = (lado: number, frente: number) => `${n(lerp(x[k], x[k + 1], f) - Math.sin(a) * lado * larg + Math.cos(a) * frente * larg)} ${n(lerp(y[k], y[k + 1], f) + Math.cos(a) * lado * larg + Math.sin(a) * frente * larg)}`
      if (!pelo) return `Q${ponto(0, 0.36)} `
      return DENTES.map(([lado, frente]) => `L${ponto(lado * sentido, frente)}`).join('') + 'L'
    }
    const tampa = (i: number, tipo: Ponta, sentido: 1 | -1) => {
      if (tipo === 'reta') return 'L'
      if (tipo === 'anel') return borda(i, sentido)
      const r = n((w[Math.min(N, Math.round(i))] / 2) * engorda)
      return `A${r} ${r} 0 0 0 `
    }
    if (aberto) return comeco === 'redonda' ? `M${volta}${tampa(de, comeco, -1)}${ida}` : `M${ida}${tampa(ate, fim, 1)}${volta}`
    return `M${ida}${tampa(ate, fim, 1)}${volta}${tampa(de, comeco, -1)}${par(em(de, 1))}Z`
  }

  return function quadro(p: number): Quadro {
    const junta = Math.min(1, Math.max(0, p / 0.24))
    // Passar do ponto aperta um pouco a volta; antes do zero, os pontos se afastam.
    const e = p <= 0.16 ? 0 : (p - 0.16) / 0.84
    const cresce = p < 0 ? 1 + p * 0.5 : lerp(1, total / (BAIXO - ALTO), e < 1 ? e * e * (2 - e) : 1)
    const ds = ((BAIXO - ALTO) * cresce) / N
    const cx = lerp(12, meio[0], macio(Math.min(1, e))), cy = lerp(12, meio[1], macio(Math.min(1, e)))
    x[0] = y[0] = 0
    for (let i = 0; i < N; i++) {
      const u = i / N
      // A volta começa em uma ponta e corre pelo corpo.
      const c = e >= 1 ? 1 + (e - 1) * 0.35 : macio(entre(e * (1 + espera) - u * espera, 0, 1))
      const a = reto + (rumo[i] - reto) * c
      x[i + 1] = x[i] + Math.cos(a) * ds
      y[i + 1] = y[i] + Math.sin(a) * ds
      t[i] = a
    }
    t[N] = t[N - 1]
    const gordo = macio(entre(e, 0.05, 0.9))
    for (let i = 0; i <= N; i++) w[i] = lerp(PONTO, larg[i], gordo)
    const c = centro(x, y)
    for (let i = 0; i <= N; i++) { x[i] += cx - c[0]; y[i] += cy - c[1] }

    const q: Quadro = { corpo: '', anel: '', fio: '', vao: '', corpoCima: '', anelCima: '', fioCima: '', cabeca: '', lingua: 0 }
    if (junta < 1) {
      const h = (junta * N) / 4
      q.corpo = trecho(0, Math.max(h, 0.01), 'redonda', 'redonda') + trecho(N / 2 - h - 0.005, N / 2 + h + 0.005, 'redonda', 'redonda') + trecho(N - Math.max(h, 0.01), N, 'redonda', 'redonda')
      return q
    }
    q.corpo = trecho(0, N, 'redonda', 'redonda')
    // Os anéis abrem do meio de cada um, primeiro na ponta que se enrola antes.
    for (const { de, ate, cor } of aneis) {
      const m = (de + ate) / 2, abre = macio(entre(e * 1.5 - m * 0.4, 0.15, 0.9))
      if (abre <= 0.02) continue
      const d = trecho(lerp(m, de, abre) * N, lerp(m, ate, abre) * N, 'anel', 'anel', 1.02)
      // Também o anel que só encosta no trecho: a ponta do pelo dele entra ali.
      if (cima && ate > cima.de - 0.05 && de < cima.ate) q[cor === 'anel' ? 'anelCima' : 'fioCima'] += d
      q[cor] += d
    }
    if (cima && e > 0.45) {
      const pontas = [cima.de === 0 ? 'redonda' : 'reta', cima.ate === 1 ? 'redonda' : 'reta'] as const
      // Um pouco além do vão, para não sobrar um risco na emenda.
      q.corpoCima = trecho(Math.max(0, cima.de * N - 1), Math.min(N, cima.ate * N + 1), ...pontas)
      // O vão segue só os lados e a ponta: onde o trecho continua no corpo, não há corte.
      q.vao = trecho(cima.de * N, cima.ate * N, ...pontas, 1, true)
    }
    if (cabeca !== undefined) {
      const i = cabeca.ponta * N, a = t[i] + (cabeca.ponta ? 0 : Math.PI), s = cabeca.tamanho * macio(entre(e, 0.25, 0.8)) * (e > 1 ? 1 + (e - 1) * 0.5 : 1)
      q.cabeca = `translate(${n(x[i])} ${n(y[i])}) rotate(${n((a * 180) / Math.PI)}) scale(${n(s)})`
      // A língua sai quando a mola passa do ponto, e volta quando ela assenta.
      q.lingua = entre(e, 1.004, 1.03)
    }
    return q
  }
}

function centro(x: ArrayLike<number>, y: ArrayLike<number>): Ponto {
  let a = 0, b = 0
  for (let i = 0; i < x.length; i++) { a += x[i]; b += y[i] }
  return [a / x.length, b / x.length]
}
