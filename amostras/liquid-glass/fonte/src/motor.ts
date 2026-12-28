// Prepara o motor de vidro sem travar a tela. O kit compila dois programas grandes e, ao ser criado e
// no primeiro desenho, para a página inteira até a placa de vídeo terminar. Aqui os dois são compilados
// antes, no mesmo contexto e em segundo plano, e o kit recebe os programas já prontos. Nenhum arquivo
// dele muda: só a tela que ele pede ao navegador é uma que já preparamos.

import type { Pecas } from './pecas'

/** O kit inteiro só é lido quando o vidro vai entrar. No Estúdio e na versão simples, ele nem roda. */
const trazer = async () => {
  const [{ getGlassEngine }, { poupar }, { vidro }] = await Promise.all([import('@/components/liquid-glass/engine'), import('./poupar'), import('./vidro')])
  return { getGlassEngine, poupar, vidro }
}
let kit: Awaited<ReturnType<typeof trazer>> | null = null
/** As peças de vidro. Existem depois de `prepararMotor`. */
export const pecasDeVidro = (): Pecas | null => kit?.vidro ?? null

export type SemVidro = 'webgl2' | 'software' | 'demorou'

const FEITO = 0x91b1 // COMPLETION_STATUS_KHR
const LIMITE = 30_000
const espera = (ms: number) => new Promise<void>((f) => setTimeout(f, ms))

export const motor = { placa: 'não informada', preparo: 0, aoPerder: () => {} }
let gl: WebGL2RenderingContext | null = null
const aliviados = new WeakSet<object>()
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
  const [vertice, liso] = textos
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
  if (g.isContextLost()) return 'demorou'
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
    motor.aoPerder()
  })
  motor.preparo = performance.now() - comeco
  return 'pronto'
}

/** Se outro preparo já começou, o contexto dele não é tocado. */
function desistir(g: WebGL2RenderingContext): SemVidro {
  if (gl === g) soltarMotor()
  return 'demorou'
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
  const este = preparar(aceitaSoftware).then((r) => {
    if (r !== 'pronto' && pronto === este) pronto = null
    return r
  })
  return (pronto = este)
}

/** Cria o motor do kit. Os componentes usam este mesmo. */
export function ligarMotor() {
  const motorDoKit = gl && kit && comTela(gl.canvas, kit.getGlassEngine)
  if (kit && motorDoKit && !aliviados.has(motorDoKit)) {
    aliviados.add(motorDoKit)
    kit.poupar(motorDoKit, gl!.canvas as HTMLCanvasElement)
  }
  return !!motorDoKit
}

/** Devolve a memória da placa. Só com os componentes de vidro fora da tela. */
export function soltarMotor() {
  const g = gl
  gl = null
  pronto = null
  if (g && !g.isContextLost()) g.getExtension('WEBGL_lose_context')?.loseContext()
}
