import { AnimatePresence } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { abrirDaLista } from '../acoes'
import { abas } from '../estado/abas'
import { avisarErro } from '../estado/avisos'
import { maquina, semProtocolo } from '../estado/endereco'
import type { Modulo } from '../estado/funcoes'
import { sessao } from '../estado/sessao'
import { aberto, abrirTela } from '../estado/tela'
import { Apagar, Buscar, Fechar, Historico } from '../marca/icones'
import { BotaoIcone } from '../pecas/Botao'
import { CampoDeTexto } from '../pecas/CampoDeTexto'
import { ItemDeMenu } from '../pecas/ItemDeMenu'
import { TelaInteira } from '../pecas/Janela'
import { IconeDoSite, Linha, Vazio } from '../pecas/Lista'
import { app } from '../ponte/app'
import type { Visita } from '../ponte/tipos'
import { LimparDados } from '../telas/LimparDados'
import { dia, hora, useT } from '../textos'

/** Anota cada página que terminou de abrir. A anônima e a do aparelho ficam de fora. */
function ligar() {
  let ligada = true
  let parar = () => {}
  // Se a tela foi refeita, é só pela resposta do motor que se sabe quais abas continuaram abertas.
  void sessao.motor.catch(() => {}).then(() => ligada && (parar = anotar()))
  return () => {
    ligada = false
    parar()
  }
}

function anotar() {
  // As que já estavam abertas foram vistas antes de a função ligar. As que ainda vão abrir contam. Com a
  // tela refeita, a página da frente carrega de novo, mas a visita é a de antes.
  const abertas = abas.ler().lista.filter((a) => a.nativa && (sessao.viva || !a.carregando))
  let vistas = new Map(abertas.map((a) => [a.id, a.url]))
  /** As que continuaram abertas, até o motor contar o endereço delas. */
  const caladas = new Set(abertas.filter((a) => !a.contou).map((a) => a.id))
  return abas.ouvir(() => {
    const { lista } = abas.ler()
    vistas = new Map([...vistas].filter(([id]) => lista.some((a) => a.id === id)))
    for (const a of lista) {
      if (a.contou && caladas.delete(a.id)) vistas.set(a.id, a.url)
      if (!a.nativa || a.carregando || a.anonima || a.arquivo !== null || a.erro || !/^https?:/.test(a.url) || vistas.get(a.id) === a.url) continue
      vistas.set(a.id, a.url)
      app.historicoRegistrar(a.url, a.titulo || semProtocolo(a.url)).catch(() => {})
    }
  })
}

const POR_VEZ = 50

function Tela() {
  const t = useT()
  const [busca, setBusca] = useState('')
  const [lista, setLista] = useState<Visita[] | null>(null)
  const [limpar, setLimpar] = useState(false)
  const [releitura, reler] = useState(0)
  const vez = useRef(0)
  const temMais = useRef(false)
  const fim = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const minha = ++vez.current
    app
      .historicoListar({ busca: busca.trim() || undefined, limite: POR_VEZ })
      .then((nova) => {
        if (minha !== vez.current) return
        temMais.current = nova.length === POR_VEZ
        setLista(nova)
      })
      .catch(avisarErro)
  }, [busca, releitura])

  // A lista continua quando o fim dela chega perto da tela.
  useEffect(() => {
    if (!lista?.length || !temMais.current) return
    const olho = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return
      olho.disconnect()
      const minha = vez.current
      app
        .historicoListar({ busca: busca.trim() || undefined, antesDe: lista.at(-1)!.quando, limite: POR_VEZ })
        .then((resto) => {
          if (minha !== vez.current) return
          temMais.current = resto.length === POR_VEZ
          setLista([...lista, ...resto])
        })
        .catch(avisarErro)
    }, { rootMargin: '600px' })
    olho.observe(fim.current!)
    return () => olho.disconnect()
  }, [lista, busca])

  const tirar = (v: Visita) => {
    setLista((l) => l?.filter((x) => x !== v) ?? null)
    app.historicoRemover(v.id).catch((e) => {
      avisarErro(e)
      reler((n) => n + 1)
    })
  }

  const dias = new Map<string, Visita[]>()
  for (const v of lista ?? []) dias.set(dia(v.quando), [...(dias.get(dia(v.quando)) ?? []), v])

  return (
    <TelaInteira
      titulo={t('historico.titulo')}
      aoVoltar={() => aberto.mudar({ tela: null })}
      acao={
        <BotaoIcone nome={t('historico.limpar')} onClick={() => setLimpar(true)}>
          <Apagar />
        </BotaoIcone>
      }
    >
      <CampoDeTexto className="px-borda pb-2" rotulo={t('historico.buscar')} placeholder={t('historico.buscar')} icone={<Buscar />} enterKeyHint="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {[...dias].map(([nome, visitas]) => (
        <section key={nome}>
          <h2 className="px-borda pt-4 pb-1 text-botao font-semibold text-quieto">{nome}</h2>
          <ul>
            {visitas.map((v) => (
              <Linha
                key={v.id}
                icone={<IconeDoSite url={v.url} />}
                titulo={v.titulo}
                nota={
                  <>
                    {hora(v.quando)} · <bdi>{maquina(v.url)}</bdi>
                  </>
                }
                aoTocar={() => abrirDaLista(v.url, v.titulo)}
              >
                <BotaoIcone nome={t('historico.tirar', { titulo: v.titulo })} className="text-quieto" onClick={() => tirar(v)}>
                  <Fechar />
                </BotaoIcone>
              </Linha>
            ))}
          </ul>
        </section>
      ))}
      <div ref={fim} />
      {lista?.length === 0 &&
        (busca.trim() ? (
          <p role="status" className="px-borda pt-5">
            {t('historico.nada', { busca: busca.trim() })}
          </p>
        ) : (
          <Vazio icone={<Historico />} titulo={t('historico.vazio')}>
            {t('historico.vazio_texto')}
          </Vazio>
        ))}
      <AnimatePresence>{limpar && <LimparDados soHistorico aoFechar={() => setLimpar(false)} aoLimpar={() => reler((n) => n + 1)} />}</AnimatePresence>
    </TelaInteira>
  )
}

function NoMenu() {
  return <ItemDeMenu icone={<Historico />} nome={useT()('historico.titulo')} aoTocar={() => abrirTela('historico')} />
}

export default { ligar, NoMenu, Tela } satisfies Modulo
