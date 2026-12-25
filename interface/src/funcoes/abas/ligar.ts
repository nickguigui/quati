// Guarda as abas para a próxima vez, devolve as da última e tira as fotos da grade.

import { abaAtual, abas, achar, devolverAbas, fechar, mostrar } from '../../estado/abas'
import { config } from '../../estado/config'
import { aparar } from '../../estado/endereco'
import { soOMaisNovo } from '../../estado/fila'
import { esquecerFotos, fotografar } from '../../estado/fotos'
import { sessao } from '../../estado/sessao'
import { aberto } from '../../estado/tela'
import { app } from '../../ponte/app'

/** Depois de carregar, a página ainda se ajeita um pouco. */
const ANTES_DA_FOTO = 700

let primeiraVez = true

export function ligar() {
  let ligada = true
  const parar: (() => void)[] = []

  void devolver().then(
    () => ligada && parar.push(guardar()),
    // Sem conseguir ler, também não escreve: apagaria o que a pessoa tinha.
    () => {},
  )
  parar.push(fotos())

  return () => {
    ligada = false
    parar.forEach((f) => f())
    aberto.mudar({ grade: false })
    const { lista, atual } = abas.ler()
    for (const aba of lista) if (aba.id !== atual) fechar(aba.id)
    esquecerFotos()
  }

  async function devolver() {
    const comeco = primeiraVez
    primeiraVez = false
    if (sessao.viva) return void (sessao.viva = false)
    const guardadas = await app.abasLer()
    if (!ligada) return
    const novas = devolverAbas(guardadas)
    const url = guardadas.find((g) => g.ativa)?.url
    const ativa = novas.find((a) => a.url === url)
    // Só no começo, e só se a pessoa ainda não foi a lugar nenhum.
    if (comeco && ativa && !sessao.reabriu && abas.ler().vista === 'inicio' && config.ler().modo === 'navegador') mostrar(ativa.id)
  }
}

function guardar() {
  const mandar = soOMaisNovo(app.abasGuardar)
  let ultimas = ''
  const conferir = () => {
    const { lista, atual, vista } = abas.ler()
    const dados = lista
      .filter((a) => !a.anonima && a.arquivo === null && /^https?:/.test(a.url))
      .map((a) => ({ url: a.url, titulo: aparar(a.titulo), ativa: vista === 'pagina' && a.id === atual }))
    const texto = JSON.stringify(dados)
    if (texto === ultimas) return
    ultimas = texto
    void mandar(dados)
  }
  conferir()
  return abas.ouvir(conferir)
}

function fotos() {
  let relogio = 0
  let ultima = ''
  const parar = abas.ouvir(() => {
    esquecerFotos((id) => !!achar(id))
    const aba = abas.ler().vista === 'pagina' ? abaAtual() : undefined
    const agora = aba?.nativa && !aba.carregando && !aba.erro ? `${aba.id} ${aba.url}` : ''
    if (agora === ultima) return
    ultima = agora
    clearTimeout(relogio)
    if (agora) relogio = window.setTimeout(() => void fotografar(aba!.id), ANTES_DA_FOTO)
  })
  return () => {
    parar()
    clearTimeout(relogio)
  }
}
