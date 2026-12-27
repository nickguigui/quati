// A cor de destaque: quem a põe na tela, e a escolha em Ajustes.

import { useLayoutEffect, useMemo, type CSSProperties } from 'react'
import { config, mudarConfig } from '../estado/config'
import { criarLoja, usar } from '../estado/loja'
import { useEscuro } from '../estado/tema'
import { Certo } from '../marca/icones'
import type { Config } from '../ponte/tipos'
import { useT, type Chave } from '../textos'
import { deHsl, legivel, paraHsl } from './cor'

type Cor = Config['destaque']

/** O fundo suave sai da primeira, em `estilos/`. A segunda é a letra e o contorno, que alguns estilos separam. */
const VARIAVEIS = ['--color-destaque', '--traco', '--color-sobre-destaque']
/** Onde o destaque aparece escrito. */
const FUNDOS = ['superficie', 'campo', 'fundo']

/** O navegador escreve a cor do jeito dele (`#fff`, `red`). O pincel devolve sempre `#rrggbb`. */
function emHex(cor: string) {
  const pincel = document.createElement('canvas').getContext('2d')!
  pincel.fillStyle = cor
  return pincel.fillStyle
}

/** As cores do estilo e do tema de agora, sem a que a pessoa pôs por cima. */
function lerPaleta() {
  const { style } = document.documentElement
  const postas = VARIAVEIS.map((v) => style.getPropertyValue(v))
  VARIAVEIS.forEach((v) => style.removeProperty(v))
  const lidas = getComputedStyle(document.documentElement)
  const [padrao, ...fundos] = ['destaque', ...FUNDOS].map((c) => emHex(lidas.getPropertyValue(`--color-${c}`).trim()))
  VARIAVEIS.forEach((v, i) => postas[i] && style.setProperty(v, postas[i]))
  return { padrao: padrao!, fundos }
}
/** `ler` evita o trabalho para quem está com a cor do estilo. */
function usePaleta(ler: boolean) {
  const escuro = useEscuro()
  const estilo = usar(config, (c) => c.estilo)
  // O tema e o estilo já estão no `<html>` quando a tela fica sabendo deles.
  return useMemo(() => (ler ? lerPaleta() : null), [ler, escuro, estilo])
}

/** A cor debaixo do dedo, enquanto ele anda pela trilha. Só vai para o Rust quando ele solta. */
const prova = criarLoja<{ cor: Cor | null }>({ cor: null })
const useCor = () => {
  const guardada = usar(config, (c) => c.destaque)
  return usar(prova, (p) => p.cor) ?? guardada
}
function guardar() {
  const { cor } = prova.ler()
  if (!cor) return
  void mudarConfig({ destaque: cor })
  prova.mudar({ cor: null })
}

/** Não desenha nada: põe a cor no `<html>`, antes de a tela ser pintada. A aba anônima tem a dela, e não muda. */
export function Destaque() {
  const cor = useCor()
  const paleta = usePaleta(cor !== 'padrao')
  useLayoutEffect(() => {
    if (cor === 'padrao' || !paleta) return
    const { style } = document.documentElement
    // Contra a superfície, o contraste já é o pedido: ela serve para o que vai escrito em cima.
    const valores = [legivel(cor, paleta.fundos), 'var(--color-destaque)', 'var(--color-superficie)']
    VARIAVEIS.forEach((v, i) => style.setProperty(v, valores[i]!))
    return () => VARIAVEIS.forEach((v) => style.removeProperty(v))
  }, [cor, paleta])
  return null
}

export const PRONTAS = {
  vermelho: '#d93636',
  laranja: '#e07b00',
  amarelo: '#e0a800',
  verde: '#3f9c35',
  agua: '#1f9e94',
  azul: '#2f6fde',
  roxo: '#7d4fd6',
  rosa: '#d6428f',
  cinza: '#777777',
} as const satisfies Record<string, Cor>
type Pronta = keyof typeof PRONTAS
const NOMES = Object.keys(PRONTAS) as Pronta[]

/** O nome da cor que está valendo. */
export const nomeDaCor = (cor: Cor): Chave => {
  const pronta = NOMES.find((n) => PRONTAS[n] === cor)
  return pronta ? `cor.${pronta}` : cor === 'padrao' ? 'aparencia.cor_padrao' : 'aparencia.outra_cor'
}

const daTrilha = (matiz: number) => deHsl({ matiz, saturacao: 0.7, claridade: 0.5 }) as Cor
/** Para dizer em palavras uma cor da trilha. O cinza não tem matiz. */
const maisPerto = (matiz: number) => {
  const falta = (n: Pronta) => 180 - Math.abs(180 - (Math.abs(paraHsl(PRONTAS[n]).matiz - matiz) % 360))
  return NOMES.filter((n) => n !== 'cinza').sort((a, b) => falta(a) - falta(b))[0]!
}

export function EscolhaDeCor() {
  const t = useT()
  const cor = useCor()
  const { padrao, fundos } = usePaleta(true)!
  // Cada bolinha já é a cor que vai aparecer, com a claridade acertada.
  const vista = (c: string) => legivel(c, fundos)
  const trilha = useMemo(() => Array.from({ length: 13 }, (_, i) => vista(daTrilha(i * 30))).join(), [fundos])
  const pronta = NOMES.find((n) => PRONTAS[n] === cor)
  const livre = cor !== 'padrao' && !pronta
  const matiz = Math.round(paraHsl(cor === 'padrao' ? padrao : cor).matiz)
  useLayoutEffect(() => guardar, [])

  const bolinha = (valor: Cor, nome: string, tinta: string) => (
    <label key={valor} title={nome} className="grid size-toque cursor-pointer place-items-center justify-self-center rounded-full has-focus-visible:outline-3 has-focus-visible:-outline-offset-3">
      <input type="radio" name="destaque" aria-label={nome} className="sr-only" checked={cor === valor} onChange={() => void mudarConfig({ destaque: valor })} />
      <span className="aperta grid size-9 place-items-center rounded-full text-superficie" style={{ background: tinta }}>
        {cor === valor && <Certo />}
      </span>
    </label>
  )
  return (
    <>
      <div role="radiogroup" aria-label={t('aparencia.cor')} className="grid grid-cols-5 gap-y-1 px-2">
        {bolinha('padrao', t('aparencia.cor_padrao'), padrao)}
        {NOMES.map((n) => bolinha(PRONTAS[n], t(`cor.${n}`), vista(PRONTAS[n])))}
      </div>
      <label className="mt-1 block px-borda">
        <span className="text-botao font-semibold">{t('aparencia.outra_cor')}</span>
        <input
          ref={ouvirFim}
          type="range"
          min={0}
          max={359}
          value={matiz}
          aria-valuetext={t(`cor.${maisPerto(matiz)}`)}
          onChange={(e) => prova.mudar({ cor: daTrilha(e.target.valueAsNumber) })}
          className="matiz mt-1"
          style={{ '--trilha': trilha, '--daqui': livre ? 'var(--color-destaque)' : 'var(--color-superficie)' } as CSSProperties}
        />
      </label>
      <p className="mt-1 px-borda text-nota text-quieto">{t('aparencia.cor_nota')}</p>
    </>
  )
}

/** O `onChange` do React avisa a cada passo. Este só avisa quando a pessoa termina, pelo dedo, pelas setas ou pelo leitor de tela. */
function ouvirFim(el: HTMLInputElement | null) {
  el?.addEventListener('change', guardar)
  return () => el?.removeEventListener('change', guardar)
}
