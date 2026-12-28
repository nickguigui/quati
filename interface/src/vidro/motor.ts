// Prepara o motor de vidro sem travar a tela. O kit compila dois programas grandes e, ao ser criado e
// no primeiro desenho, para a página inteira até a placa de vídeo terminar. Aqui os dois são compilados
// antes, no mesmo contexto e em segundo plano, e o kit recebe os programas já prontos. Nenhum arquivo
// dele muda: só a tela que ele pede ao navegador é uma que já preparamos.

import type { Pecas } from './encaixe'

/** O kit só é lido quando o vidro vai entrar. */
const trazer = async () => {
  const [{ getGlassEngine }, { poupar }, { vidro }] = await Promise.all([import('./components/liquid-glass/engine'), import('./poupar'), import('./vidro')])
  return { getGlassEngine, poupar, vidro }
}
let kit: Awaited<ReturnType<typeof trazer>> | null = null
/** As peças de vidro. Existem depois de `prepararMotor`. */
export const pecasDeVidro = (): Pecas | null => kit?.vidro ?? null

/** `perdido`: o sistema tomou a placa no meio do preparo. Dá para tentar de novo. */
export type SemVidro = 'webgl2' | 'software' | 'demorou' | 'perdido'

const FEITO = 0x91b1 // COMPLETION_STATUS_KHR
const LIMITE = 30_000
const espera = (ms: number) => new Promise<void>((f) => setTimeout(f, ms))

export const motor = { placa: '', preparo: 0, aoPerder: () => {} }
let gl: WebGL2RenderingContext | null = null
/** O que o motor em uso deixou ligado na página, e como fazê-lo dormir. */
let ligado: { ouvidos: Ouvidos; poupado: ReturnType<typeof import('./poupar').poupar> } | null = null
let pronto: Promise<SemVidro | 'pronto'> | null = null

/** Entrega `tela` no primeiro canvas que `f` criar. */
function comTela<T>(tela: unknown, f: () => T): T {
  const criar = document.createElement
  let entregue = false
  document.createElement = function (this: Document, nome: string, opcoes?: ElementCreationOptions) {
    if (entregue || nome !== 'canvas') return criar.call(document, nome, opcoes)
    entregue = true
    return tela
  } as typeof criar
  try {
    return f()
  } finally {
    delete (document as { createElement?: unknown }).createElement
  }
}

type Ouvidos = { ligar: () => void; desligar: () => void }

/** O kit nunca desliga o que ouve da página. Aqui fica anotado o que `f` ligou, para poder sair inteiro. */
function anotando<T>(f: () => T): { feito: T; ouvidos: Ouvidos } {
  const anotados: Ouvidos[] = []
  const { addEventListener } = EventTarget.prototype
  const Olho = window.MutationObserver
  EventTarget.prototype.addEventListener = function (tipo, ouvir, opcoes) {
    addEventListener.call(this, tipo, ouvir, opcoes)
    // O aviso de contexto perdido fica: é por ele que o kit sabe que precisa de um motor novo.
    if (this instanceof HTMLCanvasElement) return
    anotados.push({ ligar: () => addEventListener.call(this, tipo, ouvir, opcoes), desligar: () => this.removeEventListener(tipo, ouvir, opcoes) })
  }
  window.MutationObserver = class extends Olho {
    override observe(onde: Node, como?: MutationObserverInit) {
      super.observe(onde, como)
      anotados.push({ ligar: () => super.observe(onde, como), desligar: () => this.disconnect() })
    }
  }
  try {
    return { feito: f(), ouvidos: { ligar: () => anotados.forEach((a) => a.ligar()), desligar: () => anotados.forEach((a) => a.desligar()) } }
  } finally {
    EventTarget.prototype.addEventListener = addEventListener
    window.MutationObserver = Olho
  }
}

/** Ensaia a criação do motor com um WebGL de mentira, só para ouvir quais programas ele pede. */
function ouvirProgramas(getGlassEngine: () => unknown) {
  const textos: string[] = []
  const nada = () => ({})
  const falso = { VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, createShader: nada, createProgram: nada, attachShader: nada, linkProgram: nada, compileShader: nada, shaderSource: (_: unknown, t: string) => textos.push(t), getProgramParameter: () => { throw textos } }
  try {
    comTela({ getContext: () => falso }, getGlassEngine)
  } catch (e) {
    if (e !== textos) throw e
  }
  const [vertice = '', liso = ''] = textos
  // O segundo é o primeiro com a face fosca ligada, como o próprio motor faz.
  return { vertice, partes: [liso, liso.replace('\n', '\n#define FACE\n')] }
}

function abrirContexto(aceitaSoftware: boolean): SemVidro | null {
  const opcoes = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }
  const novo = (mais = {}) => document.createElement('canvas').getContext('webgl2', { ...opcoes, ...mais })
  gl = novo({ failIfMajorPerformanceCaveat: true })
  const lento = !gl
  gl ??= novo()
  if (!gl) return 'webgl2'
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  motor.placa = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  if (aceitaSoftware || !(lento || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(motor.placa))) return null
  soltarMotor()
  return 'software'
}

async function preparar(aceitaSoftware: boolean): Promise<SemVidro | 'pronto'> {
  const comeco = performance.now()
  const nao = abrirContexto(aceitaSoftware)
  if (nao || !gl) return nao ?? 'webgl2'
  const g = gl
  kit ??= await trazer()
  if (g.isContextLost()) return desistir(g)
  const passou = () => performance.now() - comeco > LIMITE || g.isContextLost()
  const { vertice, partes } = ouvirProgramas(kit.getGlassEngine)
  const paralelo = g.getExtension('KHR_parallel_shader_compile')
  const compilar = (tipo: number, texto: string) => {
    const s = g.createShader(tipo)!
    g.shaderSource(s, texto)
    g.compileShader(s)
    return s
  }
  // Espera a placa sem perguntar nada que pare a página.
  const terminou = async () => {
    const marca = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0)!
    g.flush()
    while (g.getSyncParameter(marca, g.SYNC_STATUS) !== g.SIGNALED) {
      if (passou()) return false
      await espera(16)
    }
    g.deleteSync(marca)
    return true
  }
  const vs = compilar(g.VERTEX_SHADER, vertice)
  const mornos = new Map<string, WebGLProgram>()
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer())
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW)
  g.enableVertexAttribArray(0)
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0)
  g.canvas.width = g.canvas.height = 2
  for (const texto of partes) {
    const p = g.createProgram()!
    g.attachShader(p, vs)
    g.attachShader(p, compilar(g.FRAGMENT_SHADER, texto))
    g.bindAttribLocation(p, 0, 'a')
    g.linkProgram(p)
    while (paralelo && !g.getProgramParameter(p, FEITO)) {
      if (passou()) return desistir(g)
      await espera(16)
    }
    if (!(await terminou())) return desistir(g)
    if (!g.getProgramParameter(p, g.LINK_STATUS)) return desistir(g)
    // Muitas placas só terminam de compilar no primeiro desenho: ele acontece aqui, onde ninguém vê.
    g.useProgram(p)
    g.drawArrays(g.TRIANGLES, 0, 3)
    if (!(await terminou())) return desistir(g)
    mornos.set(texto, p)
  }
  entregarProntos(g, mornos)
  g.canvas.addEventListener('webglcontextlost', () => {
    // Se fomos nós que soltamos, não há o que avisar.
    if (gl !== g) return
    soltarMotor()
    // O kit ouve isto depois de nós, e só então larga o motor perdido. Antes disso não dá para fazer outro.
    setTimeout(() => motor.aoPerder())
  })
  motor.preparo = performance.now() - comeco
  return 'pronto'
}

/** Se outro preparo já começou, o contexto dele não é tocado. */
function desistir(g: WebGL2RenderingContext | null): SemVidro {
  const perdido = g?.isContextLost()
  if (gl === g) soltarMotor()
  return perdido ? 'perdido' : 'demorou'
}

/** Quando o motor pedir um dos programas já compilados, recebe o pronto. O resto segue normal. */
function entregarProntos(g: WebGL2RenderingContext, mornos: Map<string, WebGLProgram>) {
  const nativo = WebGL2RenderingContext.prototype
  const pulados = new WeakSet<object>()
  const prontos = new Set<unknown>(mornos.values())
  let ultimo = ''
  g.shaderSource = (s, texto) => {
    ultimo = texto
    if (mornos.has(texto)) pulados.add(s)
    else nativo.shaderSource.call(g, s, texto)
  }
  g.compileShader = (s) => void (pulados.has(s) || nativo.compileShader.call(g, s))
  g.createProgram = () => mornos.get(ultimo) ?? nativo.createProgram.call(g)
  g.attachShader = (p, s) => void (prontos.has(p) || nativo.attachShader.call(g, p, s))
  g.bindAttribLocation = (p, i, nome) => void (prontos.has(p) || nativo.bindAttribLocation.call(g, p, i, nome))
  g.linkProgram = (p) => void (prontos.has(p) || nativo.linkProgram.call(g, p))
}

/** Só pode haver um preparo por vez. Depois de solto, o motor é preparado de novo. */
export function prepararMotor(aceitaSoftware: boolean) {
  if (pronto) return pronto
  // O vidro é enfeite: um erro aqui, como o de uma placa que sumiu no meio, deixa a versão simples no lugar.
  const este = preparar(aceitaSoftware)
    .catch(() => desistir(gl))
    .then((r) => {
      if (r !== 'pronto' && pronto === este) pronto = null
      return r
    })
  return (pronto = este)
}

/** Cria o motor do kit. Os componentes usam este mesmo. */
export function ligarMotor() {
  if (!gl || !kit) return false
  const tela = gl.canvas as HTMLCanvasElement
  const { getGlassEngine, poupar } = kit
  const { feito, ouvidos } = anotando(() => comTela(tela, getGlassEngine))
  if (!feito) {
    ouvidos.desligar()
    return false
  }
  // Um motor já ligado continua: só há o que fazer na primeira vez.
  ligado ??= { ouvidos, poupado: poupar(feito, tela) }
  return true
}

/** Dormindo, o motor não ouve a página, não pede quadros e não desenha. O que já está desenhado fica. */
export function dormir(sim: boolean) {
  if (!ligado) return
  const { ouvidos, poupado } = ligado
  // Antes de ligar, desliga: o mesmo ouvido não pode entrar duas vezes.
  ouvidos.desligar()
  if (sim) poupado.dormir()
  else {
    ouvidos.ligar()
    poupado.acordar()
  }
}

/** Devolve a memória da placa e tudo o que o motor ligou na página. Só com os componentes de vidro fora da tela. */
export function soltarMotor() {
  const g = gl
  gl = null
  pronto = null
  ligado?.ouvidos.desligar()
  ligado?.poupado.desligar()
  ligado = null
  if (g && !g.isContextLost()) g.getExtension('WEBGL_lose_context')?.loseContext()
}
