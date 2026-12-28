// A tela de sons e o caminho do MP3 da pessoa: do Rust até o som, e de volta ao original com o motivo.

import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TAXA } from '../src/sons/sintese'
import pt from '../../idiomas/pt-BR.json'

type Arquivo = { nome: string; dados: ArrayBuffer }
type Botao = ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: string }

/** Quadros de MP3 vazios, de 128 kbps em 44,1 kHz: 26 ms cada um. */
function mp3(segundos: number) {
  const quadros = Math.round((segundos * 44_100) / 1152)
  const b = new Uint8Array(quadros * 417)
  for (let i = 0; i < quadros; i++) b.set([0xff, 0xfb, 0x90, 0], i * 417)
  return b.buffer
}

/** O que o Rust guarda, por tipo. Sobrevive a ligar e desligar. */
let guardados: Map<string, Arquivo>
/** O que havia antes do último escolhido. Só volta se a interface recusar o novo. */
let deAntes: Map<string, Arquivo>
/** O que a pessoa escolhe no seletor: nada, se ela desistir; um texto, se o Rust recusar. */
let escolha: Arquivo | string | null
let falhas: Set<string>
/** Segura as respostas de um comando até alguém soltar. */
let espera: Map<string, Promise<void>>
let chamadas: string[]
/** O motor abre o MP3, ou não consegue. */
let abre: boolean

async function rust(comando: string, d: { tipo: string; config: object; recusado?: boolean }) {
  if (/^so(m|ns)_/.test(comando)) chamadas.push([comando, d?.tipo].filter(Boolean).join(' '))
  await espera.get(comando)
  if (falhas.has(comando)) throw 'falha_interna'
  const listar = () => [...guardados].map(([tipo, { nome }]) => ({ tipo, nome }))
  switch (comando) {
    case 'sons_listar': return listar()
    case 'som_escolher':
      if (typeof escolha === 'string') throw escolha
      if (escolha) {
        const antes = guardados.get(d.tipo)
        if (antes) deAntes.set(d.tipo, antes)
        else deAntes.delete(d.tipo)
        guardados.set(d.tipo, escolha)
      }
      return escolha && { tipo: d.tipo, nome: escolha.nome }
    case 'som_ler': return guardados.get(d.tipo)!.dados.slice(0)
    case 'som_remover': {
      const antes = d.recusado && deAntes.get(d.tipo)
      guardados.delete(d.tipo)
      deAntes.delete(d.tipo)
      if (antes) guardados.set(d.tipo, antes)
      return listar()
    }
    default: return {}
  }
}

let meus: typeof import('../src/sons/meus')
let sons: typeof import('../src/sons')
let avisos: typeof import('../src/estado/avisos').avisos
let config: typeof import('../src/estado/config').config
let silencioso: typeof import('../src/estado/silencioso').silencioso
let ligadas: typeof import('../src/estado/ligadas')
let loja: typeof import('../src/estado/loja')
let Sons: typeof import('../src/telas/Sons').default
let efeitos: { ligar: () => () => void }
let trocas: [string, boolean][]
let parar: () => void
let botoes: Map<string, Botao>

const assentar = () => new Promise((ok) => setTimeout(ok, 5))
const nomes = () => meus.meus.ler().nomes
const aviso = () => avisos.ler().atual?.chave
const ligar = async () => {
  parar = efeitos.ligar()
  await assentar()
}
const funcaoLigada = (ligada: boolean) => ligadas.funcoes.mudar({ lista: [{ id: 'efeitos_sonoros', depende: [], disponivel: true, ligada, pacotes: [] }] as never })
/** Desenha a tela e guarda os botões dela pelo nome que o leitor de tela fala. */
function desenhar() {
  botoes = new Map()
  return renderToStaticMarkup(<Sons aoFechar={() => {}} />).replace(/<!-- -->/g, '')
}
const apertar = async (nome: string) => {
  const vizinho = { focus: vi.fn() }
  botoes.get(nome)!.onClick!({ currentTarget: { previousElementSibling: vizinho } } as never)
  await assentar()
}

beforeEach(async () => {
  vi.resetModules()
  guardados = new Map()
  deAntes = new Map()
  escolha = { nome: 'sino.mp3', dados: mp3(1) }
  falhas = new Set()
  espera = new Map()
  chamadas = []
  abre = true
  trocas = []
  parar = () => {}
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', Object.assign(new EventTarget(), { body: {}, documentElement: { style: { setProperty() {} }, dataset: {}, toggleAttribute() {} } }))
  vi.stubGlobal('navigator', { userAgent: 'Android', languages: ['pt-BR'] })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  vi.stubGlobal('CSS', { supports: () => true })
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', 740)
  vi.stubGlobal('addEventListener', () => {})
  vi.stubGlobal('removeEventListener', () => {})
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData() {
      if (!abre) throw new Error('EncodingError')
      return { duration: 1, numberOfChannels: 1, getChannelData: () => Float32Array.from({ length: TAXA }, (_, i) => Math.sin(i / 8)) }
    }
  })
  vi.doMock('@tauri-apps/api/core', () => ({ invoke: rust, Channel: class {} }))
  vi.doMock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (c: ReactNode) => c }))
  // O servidor do React não tem lojas de fora, nem espera o conteúdo que a moldura deixa para depois.
  vi.doMock('../src/estado/loja', async (original) => ({ ...(await original<object>()), usar: (l: { ler: () => unknown }, f: (x: unknown) => unknown) => f(l.ler()) }))
  vi.doMock('../src/pecas/Janela', () => ({ TelaInteira: ({ titulo, children }: { titulo: string; children: ReactNode }) => <main aria-label={titulo}>{children}</main> }))
  vi.doMock('../src/pecas/Botao', () => ({
    Botao: ({ tipo: _, ...resto }: Botao) => {
      botoes.set(resto['aria-label'] ?? String(resto.children), resto)
      return <button {...resto} />
    },
  }))
  vi.doMock('../src/sons', async (original) => {
    const os = await original<typeof import('../src/sons')>()
    const trocarSom: typeof os.trocarSom = async (tipo, dados) => {
      const resposta = await os.trocarSom(tipo, dados)
      trocas.push([tipo, !!dados && resposta === 'ok'])
      return resposta
    }
    return { ...os, trocarSom, ouvir: vi.fn(async () => true) }
  })
  let textos: typeof import('../src/textos')
  ;[textos, meus, sons, { avisos }, { config }, { silencioso }, ligadas, loja, { default: Sons }, { default: efeitos }] = await Promise.all([
    import('../src/textos'), import('../src/sons/meus'), import('../src/sons'), import('../src/estado/avisos'), import('../src/estado/config'),
    import('../src/estado/silencioso'), import('../src/estado/ligadas'), import('../src/estado/loja'), import('../src/telas/Sons'), import('../src/funcoes/efeitos'),
  ])
  await textos.trocarIdioma('pt-BR')
  funcaoLigada(true)
})
afterEach(() => {
  parar()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  for (const m of ['@tauri-apps/api/core', 'react-dom', '../src/estado/loja', '../src/pecas/Janela', '../src/pecas/Botao', '../src/sons']) vi.doUnmock(m)
})

describe('os MP3 da pessoa ao ligar', () => {
  it('voltam todos, cada um no seu som', async () => {
    guardados.set('tema', { nome: 'galo.mp3', dados: mp3(2) }).set('abas_fechar', { nome: 'porta.mp3', dados: mp3(1) })
    await ligar()
    expect(nomes()).toEqual({ tema: 'galo.mp3', abas_fechar: 'porta.mp3' })
    expect(trocas).toEqual([['tema', true], ['abas_fechar', true]])
    expect(aviso()).toBeUndefined()
    parar()
    expect(nomes()).toEqual({})
  })

  it('sem o nome do arquivo, o MP3 continua sendo o da pessoa', async () => {
    guardados.set('tema', { nome: '', dados: mp3(1) })
    await ligar()
    expect(nomes()).toEqual({ tema: '' })
  })

  it('um que não abre mais sai com o motivo, e não impede os outros', async () => {
    guardados.set('tema', { nome: 'longo.mp3', dados: mp3(9) }).set('menus', { nome: 'bom.mp3', dados: mp3(1) })
    await ligar()
    expect(nomes()).toEqual({ menus: 'bom.mp3' })
    expect([...guardados.keys()]).toEqual(['menus'])
    expect(aviso()).toBe('sons.recusa_longo')
  })

  it('uma falha ao ler avisa, mas não apaga o arquivo da pessoa', async () => {
    guardados.set('tema', { nome: 'galo.mp3', dados: mp3(1) })
    falhas.add('som_ler')
    await ligar()
    expect(aviso()).toBe('erro.falha_interna')
    expect(chamadas).not.toContain('som_remover tema')
    expect(guardados.has('tema')).toBe(true)
  })

  it('desligar no meio esquece tudo, e o que estava a caminho não entra', async () => {
    guardados.set('tema', { nome: 'galo.mp3', dados: mp3(1) })
    let soltar = () => {}
    espera.set('som_ler', new Promise((ok) => (soltar = ok)))
    const antes = loja.escutasAbertas()
    await ligar()
    parar()
    soltar()
    await assentar()
    expect(trocas).toEqual([])
    expect(nomes()).toEqual({})
    expect(loja.escutasAbertas()).toBe(antes)
  })
})

describe('escolher um MP3', () => {
  beforeEach(ligar)

  it('troca o som e mostra o nome; voltar ao original desfaz os dois', async () => {
    await meus.escolherMeu('botoes')
    expect(nomes()).toEqual({ botoes: 'sino.mp3' })
    expect(trocas).toEqual([['botoes', true]])
    await meus.voltarAoOriginal('botoes')
    expect(nomes()).toEqual({})
    expect(guardados.size).toBe(0)
    expect(trocas.at(-1)).toEqual(['botoes', false])
    expect(aviso()).toBeUndefined()
  })

  it('desistir não é erro, e o MP3 de antes continua', async () => {
    await meus.escolherMeu('botoes')
    escolha = null
    chamadas = []
    await meus.escolherMeu('botoes')
    expect(chamadas).toEqual(['som_escolher botoes'])
    expect(nomes()).toEqual({ botoes: 'sino.mp3' })
    expect(aviso()).toBeUndefined()
  })

  it.each([
    ['grande', () => new ArrayBuffer(1024 * 1024 + 1)],
    ['longo', () => mp3(6)],
    ['ruim', () => new TextEncoder().encode('isto não é um MP3').buffer as ArrayBuffer],
  ])('%s: diz o motivo, e o MP3 de antes volta a tocar', async (motivo, dados) => {
    await meus.escolherMeu('tema')
    escolha = { nome: 'outro.mp3', dados: dados() }
    await meus.escolherMeu('tema')
    expect(aviso()).toBe(`sons.recusa_${motivo}`)
    expect([...guardados.values()].map((s) => s.nome)).toEqual(['sino.mp3'])
    expect(nomes()).toEqual({ tema: 'sino.mp3' })
    expect(trocas.at(-1)).toEqual(['tema', true])
    // E tirar o som não traz nenhum dos dois.
    await meus.voltarAoOriginal('tema')
    expect(guardados.size).toBe(0)
    expect(nomes()).toEqual({})
  })

  it.each([
    ['sem outro antes', 'longo', () => guardados.clear(), () => mp3(6)],
    ['com um de antes que também não abre', 'ruim', () => (abre = false), () => mp3(1)],
  ])('%s, volta ao som do app', async (_, motivo, preparar, dados) => {
    if (motivo === 'ruim') await meus.escolherMeu('tema')
    preparar()
    escolha = { nome: 'outro.mp3', dados: dados() }
    await meus.escolherMeu('tema')
    expect(aviso()).toBe(`sons.recusa_${motivo}`)
    expect(chamadas.at(-1)).toBe('som_remover tema')
    expect(guardados.size).toBe(0)
    expect(nomes()).toEqual({})
    expect(trocas.at(-1)).toEqual(['tema', false])
  })

  // O Rust confere antes de guardar: nada foi trocado, e não há o que apagar.
  it.each([['arquivo_grande', 'sons.recusa_grande'], ['arquivo_recusado', 'sons.recusa_ruim'], ['sem_espaco', 'erro.sem_espaco']])('recusado pelo Rust com %s, o MP3 de antes continua', async (codigo, chave) => {
    await meus.escolherMeu('tema')
    escolha = codigo
    chamadas = []
    await meus.escolherMeu('tema')
    expect(aviso()).toBe(chave)
    expect(chamadas).toEqual(['som_escolher tema'])
    expect(nomes()).toEqual({ tema: 'sino.mp3' })
  })

  it('se o Rust não conseguir apagar, o MP3 continua valendo e a pessoa fica sabendo', async () => {
    await meus.escolherMeu('tema')
    falhas.add('som_remover')
    await meus.voltarAoOriginal('tema')
    expect(aviso()).toBe('erro.falha_interna')
    expect(nomes()).toEqual({ tema: 'sino.mp3' })
    expect(trocas.at(-1)).toEqual(['tema', true])
  })
})

describe('a tela', () => {
  const SONS = ['Abrir aba', 'Fechar aba', 'Menus', 'Botões', 'Chaves', 'Tema']

  it('desligada, só tem a chave geral e uma frase', () => {
    funcaoLigada(false)
    const html = desenhar()
    expect(html.match(/<input/g)).toHaveLength(1)
    expect(html).toContain(pt['sons.desligado'])
    expect(botoes.size).toBe(0)
  })

  it('ligada, tem a geral, o volume, as cinco chaves e dois botões por som', () => {
    const html = desenhar()
    expect(html.match(/type="checkbox"/g)).toHaveLength(6)
    expect(html).toMatch(/type="range"[^>]*aria-valuetext="60%"/)
    expect([...botoes.keys()]).toEqual(SONS.flatMap((s) => [`Ouvir: ${s}`, `Usar meu MP3: ${s}`]))
    expect(html).not.toContain(pt['sons.silencioso'])
  })

  it('o som trocado mostra o nome do arquivo e como voltar', () => {
    meus.meus.mudar({ nomes: { abas_fechar: 'porta.mp3', tema: '' } })
    const html = desenhar()
    expect(html).toContain('porta.mp3')
    expect([...botoes.keys()].filter((n) => n.startsWith('Voltar'))).toEqual(['Voltar ao original: Fechar aba', 'Voltar ao original: Tema'])
    // O Rust não achou o nome do segundo. Ele continua sendo o da pessoa.
    expect(html).toContain(pt['sons.do_mp3'])
    expect(html.split(pt['sons.do_app'])).toHaveLength(SONS.length - 2 + 1)
  })

  it('diz que o celular está no silencioso, e que o volume está em 0', () => {
    silencioso.mudar({ ligado: true })
    config.mudar({ sons: { ...config.ler().sons, volume: 0 } })
    const html = desenhar()
    expect(html).toContain(pt['sons.silencioso'])
    expect(html).toContain(pt['sons.volume_zero'])
  })

  it('cada botão age no som dele', async () => {
    await ligar()
    desenhar()
    await apertar('Ouvir: Fechar aba')
    expect(sons.ouvir).toHaveBeenLastCalledWith('abas_fechar')
    expect(aviso()).toBeUndefined()
    // O segundo som da mesma chave, e não o primeiro.
    await apertar('Usar meu MP3: Fechar aba')
    expect(nomes()).toEqual({ abas_fechar: 'sino.mp3' })
    desenhar()
    await apertar('Voltar ao original: Fechar aba')
    expect(nomes()).toEqual({})
  })

  it('se a prévia não toca, diz por quê', async () => {
    vi.mocked(sons.ouvir).mockResolvedValue(false)
    desenhar()
    await apertar('Ouvir: Tema')
    expect(aviso()).toBe('sons.nao_tocou')
    config.mudar({ sons: { ...config.ler().sons, volume: 0 } })
    await apertar('Ouvir: Tema')
    expect(aviso()).toBe('sons.volume_zero')
    silencioso.mudar({ ligado: true })
    await apertar('Ouvir: Tema')
    expect(aviso()).toBe('sons.silencioso')
  })
})
