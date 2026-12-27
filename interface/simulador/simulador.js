// Faz as vezes do Rust e dos sites, para ver a interface em um navegador comum. Só existe no
// desenvolvimento: `npm run build` não olha esta pasta, e um teste confere (SIMULADOR-DO-QOTO).
//
// `__sim` no console: `emitir(evento)`, `pedir(especie, campos)`, `baixar(nome)`, `rolar(sentido)`, `chamadas`,
// `contar()`. A roda do mouse sobre o site também rola.
;(() => {
  const NO_ANDROID = /Android/i.test(navigator.userAgent)
  const inicio = window.__simInicio ?? {}
  const sim = (window.__sim = { chamadas: [], toquesNoSite: 0, falhas: { ...inicio.falhas }, demora: inicio.demora ?? 15 })

  // ------------------------------------------------ conta o que ficou ligado, antes de tudo
  const relogios = new Set()
  const escutas = new Map()
  const olhos = new Set()
  const { setTimeout: marcar, clearTimeout: desmarcar, setInterval: repetir, clearInterval: pararDeRepetir } = window
  window.setTimeout = (f, ms, ...resto) => {
    const id = marcar(() => (relogios.delete(id), f(...resto)), ms)
    relogios.add(id)
    return id
  }
  window.setInterval = (...a) => {
    const id = repetir(...a)
    relogios.add(id)
    return id
  }
  window.clearTimeout = (id) => (relogios.delete(id), desmarcar(id))
  window.clearInterval = (id) => (relogios.delete(id), pararDeRepetir(id))
  const { addEventListener: ouvir, removeEventListener: largar } = EventTarget.prototype
  const global = (alvo) => alvo === window || alvo === undefined || alvo === document || alvo instanceof MediaQueryList
  EventTarget.prototype.addEventListener = function (tipo, f, o) {
    if (global(this)) escutas.set(tipo, (escutas.get(tipo) ?? new Set()).add(f))
    return ouvir.call(this ?? window, tipo, f, o)
  }
  EventTarget.prototype.removeEventListener = function (tipo, f, o) {
    if (global(this)) escutas.get(tipo)?.delete(f)
    return largar.call(this ?? window, tipo, f, o)
  }
  for (const nome of ['ResizeObserver', 'IntersectionObserver', 'MutationObserver']) {
    const De = window[nome]
    window[nome] = class extends De {
      observe(...a) {
        olhos.add(this)
        super.observe(...a)
      }
      disconnect() {
        olhos.delete(this)
        super.disconnect()
      }
    }
  }
  sim.contar = () => ({ relogios: relogios.size, escutas: [...escutas.values()].reduce((s, e) => s + e.size, 0), olhos: olhos.size })
  const daqui = (f, ms) => marcar(f, ms)

  // ------------------------------------------------ os sites
  let canal = null
  let ordem = 0
  const emitir = (sim.emitir = (evento) => canal && window[`_${canal}`]?.({ index: ordem++, message: evento }))
  const abas = new Map()
  let ativa = 0
  let proxima = 1
  const margens = { cima: 0, baixo: 0, esquerda: 0, direita: 0, teclado: 0, ...inicio.margens }
  sim.margens = (m) => (Object.assign(margens, m), arrumar(), emitir({ tipo: 'margens', ...margens }))
  let barras = { cima: 0, baixo: 0 }
  let areas = [[0, 0, 1e4, 1e4]]
  let escondido = false

  const cor = (s) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7)
  const palco = document.createElement('div')
  palco.id = 'site-simulado'
  const arrumar = () => {
    const aba = abas.get(ativa)
    const visivel = aba && !escondido && !aba.erro && !aba.suspensa
    const t = aba?.urls[aba.onde] ?? ''
    const maquina = t && new URL(t).host
    Object.assign(palco.style, {
      position: 'fixed',
      zIndex: NO_ANDROID ? -1 : 2147483647,
      left: margens.esquerda + 'px',
      right: margens.direita + 'px',
      top: margens.cima + barras.cima + 'px',
      bottom: Math.max(margens.baixo, margens.teclado) + barras.baixo + 'px',
      display: visivel ? 'block' : 'none',
      overflow: 'hidden',
      background: `linear-gradient(hsl(${cor(maquina)} 60% 88%), hsl(${cor(maquina)} 50% 70%))`,
      color: '#222',
      font: '16px sans-serif',
      padding: '20px',
    })
    palco.textContent = visivel ? `Site: ${maquina}` : ''
  }
  document.addEventListener('DOMContentLoaded', () => document.body.prepend(palco))

  // No Android, o toque fora de `areas` é do site, mesmo com a interface por cima dele.
  if (NO_ANDROID) {
    const doSite = (e) => {
      const { clientX: x, clientY: y } = e
      if ((!x && !y) || areas.some(([ax, ay, l, a]) => x >= ax && x < ax + l && y >= ay && y < ay + a)) return
      if (e.type === 'pointerdown') sim.toquesNoSite++
      e.stopImmediatePropagation()
      e.preventDefault()
    }
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) ouvir.call(window, t, doSite, { capture: true, passive: false })
  }

  /** A pessoa rolou a página da frente. Como o plugin, só avisa quando o sentido muda. */
  sim.rolar = (sentido) => emitir({ tipo: 'rolagem', aba: ativa, sentido })
  let sentidoDaRoda = ''
  ouvir.call(window, 'wheel', ({ clientX, clientY, deltaY }) => {
    const r = palco.getBoundingClientRect()
    if (!deltaY || clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return
    const agora = deltaY > 0 ? 'baixo' : 'cima'
    if (agora !== sentidoDaRoda) sim.rolar((sentidoDaRoda = agora))
  }, { passive: true })

  // Desenhar a foto pesa na linha da interface, e no aparelho quem faz isso é o plugin: guardada, não atrapalha as medidas.
  const fotosProntas = new Map()
  const foto = (aba, largura) => {
    const chave = `${aba.urls[aba.onde]} ${largura} ${innerWidth}x${innerHeight}`
    if (!fotosProntas.has(chave)) fotosProntas.set(chave, desenharFoto(aba, largura))
    return fotosProntas.get(chave)
  }
  const desenharFoto = (aba, largura) => {
    const tela = document.createElement('canvas')
    const r = palco.getBoundingClientRect()
    const forma = r.width ? r.height / r.width : 1.4
    Object.assign(tela, { width: largura, height: Math.round(largura * forma) })
    const p = tela.getContext('2d')
    const m = new URL(aba.urls[aba.onde]).host
    p.fillStyle = `hsl(${cor(m)} 60% 82%)`
    p.fillRect(0, 0, tela.width, tela.height)
    p.fillStyle = '#222'
    p.font = `${largura / 16}px sans-serif`
    p.fillText(`Foto: ${m}`, largura / 18, largura / 9)
    for (let i = 0; i < 8; i++) p.fillRect(largura / 18, (largura / 9) * (2 + i), largura * (0.5 + ((i * 37) % 40) / 100), largura / 40)
    return tela.toDataURL('image/jpeg', 0.7)
  }
  const icone = (m) => {
    const tela = Object.assign(document.createElement('canvas'), { width: 32, height: 32 })
    const p = tela.getContext('2d')
    p.fillStyle = `hsl(${cor(m)} 70% 45%)`
    p.beginPath()
    p.arc(16, 16, 16, 0, 7)
    p.fill()
    return tela.toDataURL('image/png')
  }

  const pagina = (n, extra = {}) => {
    const a = abas.get(n)
    if (!a) return
    const url = a.urls[a.onde]
    emitir({ tipo: 'pagina', aba: n, url, titulo: a.titulo, podeVoltar: a.onde > 0, podeAvancar: a.onde < a.urls.length - 1, carregando: a.carregando, progresso: a.progresso, segura: url.startsWith('https:'), anonima: a.anonima, ...(a.erro ? { erro: a.erro } : {}), ...(NO_ANDROID ? {} : { som: !!a.som }), ...extra })
  }
  sim.pagina = (n, campos) => (Object.assign(abas.get(n), campos), arrumar(), pagina(n))
  const avisarAbas = () => emitir({ tipo: 'abas', ativa, lista: [...abas.keys()] })
  const ERROS = { 'certificado.exemplo': 'certificado', 'naoexiste.exemplo': 'nao_encontrado', 'lento.exemplo': 'demorou', 'offline.exemplo': 'sem_internet' }
  const carregar = (n) => {
    const a = abas.get(n)
    const vez = (a.vez = (a.vez ?? 0) + 1)
    const m = new URL(a.urls[a.onde]).host
    Object.assign(a, { carregando: true, progresso: 0.1, erro: null, titulo: '' })
    pagina(n)
    arrumar()
    const passo = (progresso, ms, fim) =>
      daqui(() => {
        if (abas.get(n)?.vez !== vez) return
        Object.assign(a, { progresso, carregando: !fim, titulo: a.nomes?.[a.urls[a.onde]] ?? `Página de ${m}` })
        if (fim) a.erro = ERROS[m] ?? null
        pagina(n)
        arrumar()
        if (fim && !a.erro && !a.anonima) emitir({ tipo: 'icone', aba: n, dados: icone(m) })
      }, ms)
    const tempo = inicio.tempoDaPagina ?? 300
    passo(0.5, tempo / 3)
    passo(0.8, (tempo * 2) / 3)
    passo(1, tempo, true)
  }
  const nova = (url, anonima = false) => {
    const n = proxima++
    abas.set(n, { urls: [url], onde: 0, anonima, titulo: '', carregando: true, progresso: 0 })
    return n
  }
  /** Um site abriu uma janela: o motor já mostra ela. */
  sim.janela = (url) => {
    const n = nova(url, abas.get(ativa)?.anonima)
    ativa = n
    avisarAbas()
    carregar(n)
    return n
  }
  // A interface recarregou, e o motor continuou com estas.
  for (const url of inicio.vivas ?? []) ativa = nova(url)

  const pedidos = new Map()
  let numero = 1
  sim.respostas = []
  sim.pedir = (especie, campos = {}) => {
    const pedido = numero++
    pedidos.set(pedido, especie)
    const a = abas.get(ativa)
    emitir({ tipo: 'pedido', pedido, aba: ativa, origem: new URL(a.urls[a.onde]).origin, especie, ...campos })
    return pedido
  }
  const cancelarPedidos = () => {
    for (const pedido of pedidos.keys()) emitir({ tipo: 'pedidoCancelado', pedido })
    pedidos.clear()
  }
  const baixas = new Map()
  let baixa = Math.floor(Date.now() / 1000)
  sim.baixar = (nome, { total = 40e6, ms = 200, passos = 10, falha = false } = {}) => {
    const id = baixa++
    const a = abas.get(ativa)
    const b = { id, aba: ativa, nome, url: 'https://arquivos.exemplo/' + nome, recebido: 0, total, estado: 'andando', anonima: !!a?.anonima }
    baixas.set(id, b)
    emitir({ tipo: 'baixa', ...b })
    let passo = 0
    const andar = () => {
      if (b.estado !== 'andando') return
      b.recebido = (Math.max(total, 1e6) * ++passo) / passos
      if (passo === passos) b.estado = falha ? 'falhou' : 'pronta'
      emitir({ tipo: 'baixa', ...b })
      daqui(andar, ms)
    }
    daqui(andar, ms)
    return id
  }
  sim.cair = (n, quebrou = true) => {
    abas.delete(n)
    if (ativa === n) ativa = 0
    avisarAbas()
    arrumar()
    emitir({ tipo: 'caiu', aba: n, quebrou })
  }

  // ------------------------------------------------ o que fica guardado
  const REGRAS = [
    ['abas', 1, 'scz'], ['favoritos', 1, 'scz'], ['historico', 1, 'scz'], ['downloads', 1, 'scz'], ['anonima', 1, 'scz', ['abas']], ['player_html', 1, 'scz'],
    ['sugestoes', 0, 'c'], ['grupos_abas', 0, 'c', ['abas']], ['barra_lateral', 0, 'cz'], ['importacao', 0, 'scz'], ['zen', 0, 'cz'], ['som_ambiente', 0, ''], ['lembretes', 0, ''],
    ['painel_desempenho', 0, 'c'], ['limitadores', 0, ''], ['suspender_abas', 1, 'scz', ['abas']], ['ia', 0, ''], ['efeitos_sonoros', 1, ''], ['vibracao', 1, 'scz'], ['barra_some', 1, 'scz'],
  ]
  const PACOTES = { s: 'simples', c: 'completo', z: 'zen' }
  /** As que nenhum pacote traz só ligam quando a pessoa pede. */
  const SO_A_PEDIDO = REGRAS.filter((r) => !r[2]).map((r) => r[0])
  const desligadas = new Set(inicio.desligadas ?? SO_A_PEDIDO)
  const aoPacote = () => (desligadas.clear(), SO_A_PEDIDO.forEach((id) => desligadas.add(id)), listar())
  const listar = () =>
    REGRAS.map(([id, existe, p, depende = []]) => ({
      id, disponivel: !!existe, depende, pacotes: [...p].map((l) => PACOTES[l]),
      ligada: !!existe && !desligadas.has(id) && depende.every((d) => !desligadas.has(d)),
    }))
  const exigir = (id) => {
    if (!listar().find((f) => f.id === id).ligada) throw 'funcao_desligada'
  }
  let numeroDeItem = 1000
  /** Um toque de um terço de segundo. */
  const MP3 = Uint8Array.from(atob('//MoxAAKwALNv0EQAq6iApdtgOAD4Pg+D58QAgCDlh9QIAmD9PBA5g+f5yjz/KO4f5T39H///+gT4RrwiwkvhPQCV9PYwcCO//MoxBAROPKMAY3YACVuaJAc0Jsko4EGVO4EFkilTREHCcJ74OEYP57+v7NRqNf//////VpaXLKt+CoSBpv5UJA0//////////MoxAYNyJo4Ad7YAP/+sBb1bJgEACtEAoFRgvguGBWDEYkI8J4bgVmP2K0eR4mJQpkxYAhIw0GYtdf2zq1VpJG/LIUnBCAa//MoxAkOKJI0AAe4iAQCQwCQTzAuDWMMt3k1TVCjCLDFMylE5IITcwCFh+lA1N5IvSAn//+v////////ev/Uy+zWVBUFgUAK//MoxAsOAI4wAAe2bGAiAIYFgD5g7g/GNouCeuBTBizAKmMPRxjgdQkmIhiAVhzsxoTBv//9n///6X//qJsgBPjkBb+BiMB1//MoxA4PEJYsAJ+4wOmBkCEYPYWZjZJwHlQjiYrQaxnpOHA0safHZhACI/tcf+MU9sM///n////0//uqylr/MqVVQRCIA0Gg//MoxAwLWI40AAe2iFRgIBFmDqpwaUpgZg3gsGGBJSnHOhgYMqxOrFp0ez//85X/3coZqLNAS7DgCAUBuYJwBBiXibHKiMIY//MoxBkMII4wAAe0bHuCebPCcaqFUyT7YJLQVwwa///f///+leUctfVTpDmIgDASBWYBgQxg3oqmYqa4YDIPJloudwqiYYVh//MoxCMMIJYoAAe2iGuF85NfsYf//zv///6V3WlMOv0yVNYHAGmBOBEYVRwpr0BHmFkAYBjnQbWBxiYYiGVJoxSW7f/////z//MoxC0MSTYkAAeoiJ////Sq5vEDwFTVXcLrgwHBcJmYKCf6zZmInAAMGRSABgW8kiilPAgnRu//rd///+////62Ve+TFOic//MoxDYMCIogAAD4SJAoFjIUEwoNMAMK0Jrjpo3wIlmDXg6gClyYt6ch6U2avKwOkSTe7/hICs///+LqTEFNRTMuMTAwqqqq//MoxEAM2J30AAG0LKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq'), (c) => c.charCodeAt(0)).buffer
  /** O que o seletor devolve: `sim.mp3 = { nome, dados }`, ou `null` para a pessoa desistir. */
  sim.mp3 = { nome: 'Sininho da vó.mp3', dados: MP3 }
  const guardado = {
    config: { idioma: 'pt-BR', busca: 'duckduckgo', animacoes: 'completas', modo: 'navegador', tema: 'sistema', noite: { de: 1140, ate: 420 }, estilo: 'vidro', vidro: 'auto', destaque: 'padrao', barra: 'dividida', organizacao: 'classica', sons: { volume: 60, abas: true, menus: true, botoes: true, chaves: true, tema: true }, primeiraVez: false, ...inicio.config },
    favoritos: inicio.favoritos ?? [],
    historico: inicio.historico ?? [],
    baixas: inicio.baixas ?? [],
    abas: inicio.abas ?? [],
    recentes: inicio.recentes ?? [],
    sons: new Map((inicio.sons ?? []).map((s) => [s.tipo, { ...s, dados: MP3 }])),
  }
  sim.guardado = guardado
  let arquivo = inicio.pendente ?? null
  sim.receberArquivo = (nome) => {
    arquivo = nome
    emitir({ tipo: 'arquivoRecebido' })
  }
  const abrirLocal = (r) => {
    const n = nova(`https://${r.id}.local.qoto.invalid/index.html`)
    abas.get(n).nomes = { [abas.get(n).urls[0]]: 'Meu jogo' }
    ativa = n
    avisarAbas()
    carregar(n)
    return n
  }
  const abrirArquivo = (nome) => {
    const r = { id: (numeroDeItem++).toString(16).padStart(32, '0'), nome, aberto: Date.now() }
    guardado.recentes = [r, ...guardado.recentes]
    return { ...r, aba: abrirLocal(r) }
  }

  const aba = (n) => {
    const a = abas.get(n)
    if (!a) throw 'aba_inexistente'
    return a
  }
  const comandos = {
    'plugin:paginas|ouvir': ({ canal: c }) => {
      canal = c.id
      daqui(() => [...abas.keys()].forEach(carregar), 0)
      return { ...margens, ativa, lista: [...abas.keys()] }
    },
    'plugin:paginas|informacoes': () => ({ sistema: NO_ANDROID ? 'android' : 'windows', motor: '150.0.1', reabriu: !!inicio.reabriu }),
    'plugin:paginas|abrir': ({ url, anonima, fundo }) => {
      if (!/^https?:/.test(url)) throw 'endereco_recusado'
      if (anonima) exigir('anonima')
      const n = nova(url, anonima)
      if (!fundo) ativa = n
      avisarAbas()
      daqui(() => carregar(n), 0)
      return { aba: n }
    },
    'plugin:paginas|trocar': ({ aba: n }) => {
      if (n) aba(n).suspensa = false
      if (n !== ativa) cancelarPedidos()
      ativa = n
      escondido = false
      avisarAbas()
      arrumar()
    },
    'plugin:paginas|fechar': ({ aba: n }) => {
      aba(n)
      abas.delete(n)
      if (ativa === n) ativa = [...abas.keys()].at(-1) ?? 0
      cancelarPedidos()
      avisarAbas()
      arrumar()
    },
    'plugin:paginas|navegar': ({ aba: n, url }) => {
      const a = aba(n)
      a.urls = [...a.urls.slice(0, a.onde + 1), url]
      a.onde++
      cancelarPedidos()
      carregar(n)
    },
    'plugin:paginas|voltar': ({ aba: n }) => {
      const a = aba(n)
      if (!a.onde) return { voltou: false }
      a.onde--
      carregar(n)
      return { voltou: true }
    },
    'plugin:paginas|avancar': ({ aba: n }) => {
      const a = aba(n)
      if (a.onde < a.urls.length - 1) a.onde++, carregar(n)
    },
    'plugin:paginas|recarregar': ({ aba: n }) => carregar(n, aba(n)),
    'plugin:paginas|parar': ({ aba: n }) => {
      const a = aba(n)
      a.vez++
      a.carregando = false
      pagina(n)
    },
    'plugin:paginas|suspender': ({ aba: n }) => {
      exigir('suspender_abas')
      if (n === ativa) throw 'falha_interna'
      aba(n).suspensa = true
    },
    'plugin:paginas|foto': ({ aba: n, largura }) => ({ foto: n === ativa ? foto(aba(n), largura) : '' }),
    'plugin:paginas|responder': (r) => void (pedidos.delete(r.pedido), sim.respostas.push(r)),
    'plugin:paginas|barra_do_sistema': () => ({}),
    'plugin:paginas|tema': () => ({}),
    'plugin:paginas|esconder_miniatura': () => ({}),
    'plugin:paginas|layout': (b) => ((barras = b), arrumar()),
    'plugin:paginas|areas': ({ retangulos }) => void (areas = retangulos),
    'plugin:paginas|menu_abrir': ({ tecnica }) => {
      if (tecnica === 'foto-pronta') return void ((escondido = true), arrumar())
      return { foto: abas.get(ativa) ? foto(abas.get(ativa), 1000) : '' }
    },
    'plugin:paginas|menu_fechar': () => ((escondido = false), arrumar()),
    'plugin:paginas|baixa_cancelar': ({ id }) => {
      const b = baixas.get(id)
      b.estado = 'cancelada'
      emitir({ tipo: 'baixa', ...b })
    },
    'plugin:paginas|baixa_abrir': () => {},
    'plugin:paginas|motor_atualizar': () => {},
    'plugin:paginas|limpar_dados': () => {},
    'plugin:paginas|sair': () => void (sim.saiu = true),

    config_ler: () => guardado.config,
    config_mudar: (c) => (guardado.config = { ...guardado.config, ...c }),
    funcoes_listar: listar,
    funcao_ligar: ({ id, ligada }) => {
      const depende = Object.fromEntries(REGRAS.map((r) => [r[0], r[3] ?? []]))
      if (ligada) [id, ...depende[id]].forEach((i) => desligadas.delete(i))
      else REGRAS.filter((r) => r[0] === id || depende[r[0]].includes(id)).forEach((r) => desligadas.add(r[0]))
      return listar()
    },
    pacote_aplicar: aoPacote,
    funcoes_padrao: aoPacote,
    destino: ({ texto }) =>
      /^\S+\.\S+$|^https?:/.test(texto)
        ? { tipo: 'abrir', url: /^https?:/.test(texto) ? texto : `https://${texto}/` }
        : { tipo: 'pesquisar', url: `https://duckduckgo.com/?q=${encodeURIComponent(texto)}` },
    avisos_ler: () => inicio.avisos ?? [],
    favoritos_listar: () => (exigir('favoritos'), guardado.favoritos),
    favorito_criar: ({ url, titulo }) => {
      exigir('favoritos')
      if (guardado.favoritos.some((f) => f.url === url)) throw 'favorito_repetido'
      const f = { id: numeroDeItem++, url, titulo, criado: Date.now() }
      guardado.favoritos = [f, ...guardado.favoritos]
      return f
    },
    favorito_mudar: ({ id, ...c }) => {
      if (c.url && !/^https?:/.test(c.url)) throw 'endereco_recusado'
      guardado.favoritos = guardado.favoritos.map((f) => (f.id === id ? { ...f, ...c } : f))
      return guardado.favoritos.find((f) => f.id === id)
    },
    favorito_remover: ({ id }) => (guardado.favoritos = guardado.favoritos.filter((f) => f.id !== id)),
    historico_registrar: ({ url, titulo }) => {
      exigir('historico')
      guardado.historico = [{ id: numeroDeItem++, url, titulo, quando: Date.now() }, ...guardado.historico]
    },
    historico_listar: ({ busca = '', antesDe = Infinity, limite }) => (
      exigir('historico'), guardado.historico.filter((h) => h.quando < antesDe && (h.titulo + h.url).toLowerCase().includes(busca.toLowerCase())).slice(0, limite)
    ),
    historico_remover: ({ id }) => void (guardado.historico = guardado.historico.filter((h) => h.id !== id)),
    historico_limpar: ({ desde = 0 }) => void (guardado.historico = guardado.historico.filter((h) => h.quando < desde)),
    baixas_registrar: ({ anonima, ...b }) => {
      exigir('downloads')
      if (!anonima) guardado.baixas = [{ ...b, quando: Date.now() }, ...guardado.baixas.filter((x) => x.id !== b.id)]
    },
    baixas_listar: () => (exigir('downloads'), guardado.baixas),
    baixa_esquecer: ({ id }) => void (guardado.baixas = guardado.baixas.filter((b) => b.id !== id)),
    abas_guardar: ({ abas }) => (exigir('abas'), (guardado.abas = abas)),
    abas_ler: () => (exigir('abas'), guardado.abas),
    html_escolher: () => (exigir('player_html'), abrirArquivo('meu jogo.zip')),
    html_pendente: () => {
      exigir('player_html')
      const nome = arquivo
      arquivo = null
      return nome && abrirArquivo(nome)
    },
    recentes_listar: () => (exigir('player_html'), guardado.recentes),
    recente_abrir: ({ id }) => ({ aba: abrirLocal(guardado.recentes.find((r) => r.id === id)) }),
    recente_remover: ({ id }) => (guardado.recentes = guardado.recentes.filter((r) => r.id !== id)),
    sons_listar: () => (exigir('efeitos_sonoros'), [...guardado.sons.values()].map(({ tipo, nome }) => ({ tipo, nome }))),
    som_escolher: ({ tipo }) => {
      exigir('efeitos_sonoros')
      if (!sim.mp3) return null
      if (sim.mp3.dados.byteLength > 1024 * 1024) throw 'arquivo_grande'
      guardado.sons.set(tipo, { tipo, ...sim.mp3, antes: guardado.sons.get(tipo) })
      return { tipo, nome: sim.mp3.nome }
    },
    som_ler: ({ tipo }) => {
      exigir('efeitos_sonoros')
      if (!guardado.sons.has(tipo)) throw 'nao_encontrado'
      return guardado.sons.get(tipo).dados.slice(0)
    },
    som_remover: ({ tipo, recusado }) => {
      const antes = recusado && guardado.sons.get(tipo)?.antes
      guardado.sons.delete(tipo)
      if (antes) guardado.sons.set(tipo, { ...antes, antes: undefined })
      return [...guardado.sons.values()].map(({ tipo, nome }) => ({ tipo, nome }))
    },
  }

  let resposta = 1
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    transformCallback(f) {
      const id = resposta++
      window[`_${id}`] = f
      return id
    },
    unregisterCallback: (id) => delete window[`_${id}`],
    invoke: (comando, dados = {}) =>
      new Promise((ok, erro) => {
        sim.chamadas.push([comando.replace('plugin:paginas|', ''), JSON.parse(JSON.stringify(dados))])
        // Demora parecida com a de verdade, e nunca na mesma volta.
        daqui(() => {
          try {
            if (sim.falhas[comando]) throw sim.falhas[comando]
            if (!comandos[comando]) throw `falha_interna: ${comando} não existe`
            const r = comandos[comando](dados)
            // `null` é resposta: a pessoa desistiu. Bytes não passam por JSON.
            ok(r instanceof ArrayBuffer || r === null ? r : JSON.parse(JSON.stringify(r ?? {})))
          } catch (e) {
            if (typeof e !== 'string') console.error(e)
            erro(typeof e === 'string' ? e : `falha_interna: ${e}`)
          }
        }, sim.demora)
      }),
  }
})()
