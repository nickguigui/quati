// O que a interface desenha no lugar do site: a foto parada, a página que voa e o que deu errado.

import { AnimatePresence, useTransform } from 'motion/react'
import * as m from 'motion/react-m'
import type { CSSProperties } from 'react'
import { voltar } from '../acoes'
import { achar, fechar, recarregar, useAbaNaTela, type Aba } from '../estado/abas'
import { useMovimento } from '../estado/config'
import { maquina } from '../estado/endereco'
import { frente, useFrente } from '../estado/frente'
import { usar } from '../estado/loja'
import { fotos } from '../estado/fotos'
import { areaDaPagina, SITES_NA_FRENTE, tela, type Caixa } from '../estado/tela'
import * as I from '../marca/icones'
import { andamento, voo, type Voo as TipoVoo } from '../movimento/voo'
import { Botao } from '../pecas/Botao'
import { Dominio } from '../pecas/Dominio'
import { IconeDoSite } from '../pecas/Lista'
import { useT, type Chave } from '../textos'

const lugar = ({ x, y, largura, altura }: Caixa): CSSProperties => ({ left: x, top: y, width: largura, height: altura })

/** Só no computador: a página parada, enquanto o site está escondido para algo passar na frente. */
export function FotoParada() {
  const { foto, dona, pronta } = usar(frente, (f) => f)
  const { de } = usar(fotos, (f) => f)
  const area = areaDaPagina(usar(tela, (t) => t))
  const aba = useAbaNaTela()
  // Ao fechar, a foto fica até o site se desenhar por cima dela.
  if (!SITES_NA_FRENTE || (!pronta && !foto) || !aba) return null
  const src = dona === aba.id ? foto : de.get(aba.id)
  return (
    <div aria-hidden className="fixed z-2 bg-superficie" style={lugar(area)}>
      {src && <img alt="" src={src} className="size-full object-cover object-left-top" />}
    </div>
  )
}

/** Cresce do lugar do toque até o tamanho da página. Só `transform` e `opacity`: pesa pouco. */
export function Voo() {
  const atual = usar(voo, (v) => v.voo)
  return <AnimatePresence>{atual && <NoAr key={atual.aba} {...atual} />}</AnimatePresence>
}

const entre = (a: number, b: number, p: number) => a + (b - a) * p

function NoAr({ aba, de, foto }: TipoVoo) {
  const area = areaDaPagina(usar(tela, (t) => t))
  const { sair } = useMovimento()
  useFrente()
  // Encolhe por igual, e o que sobra embaixo é cortado: a caixa de fora sobe e a de dentro desce o mesmo tanto.
  const conta = (p: number) => {
    const escala = Math.max(0.01, entre(de.largura / area.largura, 1, p))
    return { escala, corte: Math.max(0, area.altura - entre(de.altura, area.altura, p) / escala) }
  }
  const fora = useTransform(andamento, (p) => {
    const { escala, corte } = conta(p)
    return `translate(${entre(de.x - area.x, 0, p)}px, ${entre(de.y - area.y, 0, p) - corte * escala}px) scale(${escala})`
  })
  const dentro = useTransform(andamento, (p) => `translateY(${conta(p).corte}px)`)
  const dona = achar(aba)
  return (
    <m.div
      aria-hidden
      data-voo
      data-glass-skip=""
      className="pointer-events-none fixed z-15 origin-top-left overflow-hidden rounded-b-item will-change-transform"
      style={{ ...lugar(area), transform: fora }}
      exit={{ opacity: 0, transition: sair }}
    >
      <m.div className="grid size-full place-items-center overflow-hidden rounded-t-item bg-superficie will-change-transform" style={{ transform: dentro }}>
        {foto ? <img alt="" src={foto} decoding="sync" className="size-full object-cover object-left-top" /> : dona?.url && <IconeDoSite url={dona.url} icone={dona.icone} className="size-16 text-cabeca" />}
      </m.div>
    </m.div>
  )
}

const ERROS: Record<string, { titulo: Chave; texto: Chave }> = {
  certificado: { titulo: 'pagina.certificado', texto: 'pagina.certificado_texto' },
  sem_internet: { titulo: 'pagina.sem_internet', texto: 'pagina.sem_internet_texto' },
  nao_encontrado: { titulo: 'pagina.nao_encontrado', texto: 'pagina.nao_encontrado_texto' },
  demorou: { titulo: 'pagina.demorou', texto: 'pagina.demorou_texto' },
}
const FALHOU = { titulo: 'pagina.falhou', texto: 'pagina.falhou_texto' } as const

export function PaginaComDefeito() {
  const aba = useAbaNaTela()
  return <AnimatePresence>{aba && (aba.erro || aba.caida) ? <Defeito key={aba.id} aba={aba} /> : aba && !aba.nativa && <Vazia key="vazia" />}</AnimatePresence>
}

/** Enquanto a página não existe no motor, este fundo evita ver o que há atrás do app. */
const Vazia = () => <div className="fixed z-1 bg-superficie" style={lugar(areaDaPagina(usar(tela, (t) => t)))} />

function Defeito({ aba }: { aba: Aba }) {
  const t = useT()
  const { entrar, sair } = useMovimento()
  const area = areaDaPagina(usar(tela, (e) => e))
  useFrente()
  const { titulo, texto } = aba.caida ? { titulo: 'pagina.caiu' as const, texto: 'pagina.caiu_texto' as const } : (ERROS[aba.erro!] ?? FALHOU)
  const semSaida = aba.erro === 'certificado'
  return (
    <m.section
      aria-label={t(titulo)}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: sair }}
      transition={entrar}
      style={lugar(area)}
      className="rola fixed z-5 flex flex-col bg-superficie px-6 py-8"
    >
      <div className="m-auto w-full max-w-[400px]">
        <span className={`grid size-14 place-items-center rounded-full bg-campo [&>svg]:size-7 ${semSaida ? 'text-perigo' : 'text-quieto'}`}>{semSaida ? <I.SemCadeado /> : <I.Aviso />}</span>
        <h1 className="mt-4 text-titulo font-semibold">{t(titulo)}</h1>
        {maquina(aba.url) && <Dominio className="mt-1 text-nota text-quieto">{maquina(aba.url)}</Dominio>}
        <p className="mt-3">{t(texto)}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          {semSaida ? (
            <Botao tipo="principal" onClick={() => void voltar()}>
              {t('pagina.sair_daqui')}
            </Botao>
          ) : (
            <>
              <Botao tipo="principal" onClick={recarregar}>
                {t(aba.caida ? 'pagina.abrir_de_novo' : 'pagina.tentar')}
              </Botao>
              {aba.caida && <Botao onClick={() => fechar(aba.id)}>{t('abas.fechar_esta')}</Botao>}
            </>
          )}
        </div>
      </div>
    </m.section>
  )
}
