// Guarda as abas para a próxima vez, devolve as da última e tira as fotos da grade.

import { abaAtual, abas, achar, devolverAbas, fechar, guardavel, mostrar, mudarAba, type Aba } from '../../estado/abas'
import { config } from '../../estado/config'
import { aparar } from '../../estado/endereco'
import { soOMaisNovo } from '../../estado/fila'
import { esquecerFotos, fotografar } from '../../estado/fotos'
import { anotar, lerNota, resumo, type Nota } from '../../estado/nota'
import { sessao } from '../../estado/sessao'
import { aberto } from '../../estado/tela'
import { app } from '../../ponte/app'
import type { AbaGuardada } from '../../ponte/tipos'

/** Depois de carregar, a página ainda se ajeita um pouco. */
const ANTES_DA_FOTO = 700

/** O motor conta os endereços na hora. Passado isto, a página que falou e não tem endereço fica sem par. */
const LIMITE = 3000

let primeiraVez = true

export function ligar() {
  let ligada = true
  const parar: (() => void)[] = []

  void devolver().then(() => ligada && parar.push(guardar()))
  parar.push(fotos())

  return () => {
    ligada = false
    parar.forEach((f) => f())
    aberto.mudar({ grade: false })
    const { lista, atual } = abas.ler()
    for (const aba of lista) if (aba.id !== atual) fechar(aba.id)
    esquecerFotos()
  }

  /** Só termina com as guardadas de volta na lista. Quem grava espera por isso, ou apagaria as que faltam. */
  async function devolver() {
    await sessao.motor.catch(() => {})
    if (!ligada) return
    const comeco = primeiraVez
    primeiraVez = false
    const estavaNoInicio = abas.ler().vista === 'inicio'
    const eram = await enderecos()
    const guardadas = await ler()
    if (!ligada) return
    const nota = lerNota()
    const devolvidas = devolverAbas(guardadas, eram, nota)
    const ativa = devolvidas[guardadas.findIndex((g) => g.ativa)]
    // Só no começo, e só se a pessoa ainda não foi a lugar nenhum.
    if (!comeco || !estavaNoInicio || abas.ler().vista !== 'inicio' || aberto.ler().tela) return
    if (sessao.viva) voltarParaOnde(ativa, nota)
    else if (ativa && !sessao.reabriu && config.ler().modo === 'navegador') mostrar(ativa.id)
  }

  /** As abas que já estavam abertas, cada uma com o primeiro endereço que o motor contou dela. */
  function enderecos() {
    let eram = abas.ler().lista
    let passou = false
    const pronta = ({ id, url }: Aba) => {
      const agora = achar(id)
      return url || !agora?.nativa || (passou && agora.contou)
    }
    return new Promise<readonly Aba[]>((ok) => {
      const conferir = () => {
        // Só até ter endereço: daí em diante a página pode andar, e a guardada é a do primeiro.
        eram = eram.map((a) => (a.url ? a : { ...a, ...achar(a.id), nativa: a.nativa }))
        if (!eram.every(pronta)) return
        fim()
        ok(eram)
      }
      const relogio = setTimeout(() => ((passou = true), conferir()), LIMITE)
      const surdo = abas.ouvir(conferir)
      const fim = () => (clearTimeout(relogio), surdo())
      parar.push(fim)
      conferir()
    })
  }

  /** Tenta até conseguir, cada vez com mais calma. */
  async function ler() {
    for (let espera = 1000; ligada; espera = Math.min(espera * 2, 60_000)) {
      const guardadas = await app.abasLer().catch(() => null)
      if (guardadas) return guardadas
      if (ligada) await new Promise<void>((ok) => {
        const relogio = setTimeout(ok, espera)
        parar.push(() => clearTimeout(relogio))
      })
    }
    return []
  }
}

/** O motor não mostra nada, mas a pessoa podia estar em uma página parada ou no início anônimo. */
function voltarParaOnde(ativa: Aba | undefined, nota: Nota | null) {
  if (ativa) {
    // Se ela não está no motor, foi porque parou. Abrir de novo sozinha poderia derrubar tudo outra vez.
    if (!ativa.nativa) mudarAba(ativa.id, { caida: true })
    mostrar(ativa.id)
  } else if (nota) {
    const atual = abas.ler().lista.find((a) => a.nativa && a.nativa === nota.atual)?.id ?? 0
    abas.mudar({ atual, inicioAnonimo: nota.anonimo })
  }
}

function guardar() {
  /** O que já foi pedido, e o que o banco confirmou. */
  let pedido = ''
  let gravado = ''
  const mandar = soOMaisNovo(async ({ dados, texto, nota }: { dados: AbaGuardada[]; texto: string; nota: Omit<Nota, 'banco'> }) => {
    anotar({ ...nota, banco: resumo(dados) })
    if (texto === gravado) return
    try {
      await app.abasGuardar(dados)
      gravado = texto
    } catch {
      // Na próxima mudança, tenta de novo, mesmo que seja igual.
      gravado = pedido = ''
    }
  })
  const conferir = () => {
    const { lista, atual, vista, inicioAnonimo } = abas.ler()
    const dados = lista.filter(guardavel).map((a) => ({ url: a.url, titulo: aparar(a.titulo), ativa: vista === 'pagina' && a.id === atual }))
    const ordem = lista.filter((a) => a.nativa || guardavel(a)).map((a) => (guardavel(a) ? a.nativa : -a.nativa))
    const nota = { ordem, atual: achar(atual)?.nativa ?? 0, anonimo: inicioAnonimo }
    const texto = JSON.stringify(dados)
    const tudo = texto + JSON.stringify(nota)
    if (tudo === pedido) return
    pedido = tudo
    void mandar({ dados, texto, nota })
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
