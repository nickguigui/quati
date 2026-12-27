// O que o app sabe do vidro antes de ele chegar: se ele vale agora e onde as peças dele entram. É a única parte
// desta pasta que vai no começo do app. O resto só é buscado com o estilo Vidro e o vidro valendo.

import { createContext, useContext, useEffect, useRef, type ComponentProps, type FC, type ReactNode } from 'react'
import { abas, estaAnonimo } from '../estado/abas'
import { config } from '../estado/config'
import { criarLoja, usar } from '../estado/loja'
import { aberto } from '../estado/tela'
import type { Config } from '../ponte/tipos'

// ------------------------------------------------------------- se o vidro vale

/** Por que está na versão simples. */
export type Motivo =
  /** O estilo escolhido não é o Vidro. */
  | 'estilo'
  /** A pessoa escolheu a versão simples. */
  | 'escolha'
  /** Animações reduzidas ou desligadas, no app ou no aparelho. */
  | 'movimento'
  /** O aparelho pede mais contraste, menos transparência ou cores próprias. */
  | 'contraste'
  /** O app mediu, estava travando, e trocou. */
  | 'lento'
  /** O aparelho não consegue desenhar o vidro. */
  | 'placa'

export type Sistema = { menosMovimento: boolean; maisContraste: boolean; coresProprias: boolean }
/** `nenhuma`: não há como desenhar. `fraca`: dá, mas sem placa de vídeo, e só se a pessoa pedir. */
export type Placa = 'boa' | 'fraca' | 'nenhuma'
type Situacao = Pick<Config, 'estilo' | 'vidro' | 'animacoes'> & { sistema: Sistema; lento: boolean; placa: Placa }
/** `pode`: se a chave do menu tem efeito. Sem isso, ela aparece desligada e com o motivo. */
export type Decisao = { ligado: boolean; motivo: Motivo | null; pode: boolean }

const simples = (motivo: Motivo, pode: boolean): Decisao => ({ ligado: false, motivo, pode })

export function decidir({ estilo, vidro, animacoes, sistema, lento, placa }: Situacao): Decisao {
  if (estilo !== 'vidro') return simples('estilo', false)
  if (animacoes !== 'completas' || sistema.menosMovimento) return simples('movimento', false)
  if (sistema.coresProprias) return simples('contraste', false)
  if (placa === 'nenhuma') return simples('placa', false)
  if (vidro === 'simples') return simples('escolha', true)
  if (vidro === 'auto') {
    if (sistema.maisContraste) return simples('contraste', true)
    if (lento) return simples('lento', true)
    if (placa === 'fraca') return simples('placa', true)
  }
  return { ligado: true, motivo: null, pode: true }
}

/** O que vale agora, para a chave no menu e em Ajustes. Muda na hora da escolha, antes de o vidro aparecer. */
export const vidroLigado = criarLoja<Decisao>(simples('estilo', false))

// ------------------------------------------------------------- onde ele entra

/** O lugar que sobra para o menu, a partir do botão. */
export type Lugar = { paraCima: boolean; espaco: number }

/** As peças de vidro. Cada tela usa um conjunto inteiro, este ou o dela, e nunca os dois juntos. */
export type Pecas = {
  /** Um corpo de vidro com botões dentro. */
  Capsula: FC<{ role?: 'navigation' | 'group'; className?: string; children: ReactNode }>
  /** O campo e o botão de limpar, que se solta como uma gota. O resto vai para o `<input>`. */
  Campo: FC<Omit<ComponentProps<'input'>, 'size' | 'value' | 'defaultValue' | 'onChange'> & { value: string; aoMudar: (texto: string) => void; sinal: ReactNode; limpar: string }>
  /** O botão do menu e o menu, que nasce dele. `simbolo` fica no lugar do botão enquanto o menu está aberto. */
  Menu: FC<{ nome: string; simbolo: (aberto: boolean) => ReactNode; children: (lugar: Lugar) => ReactNode }>
  Item: FC<{ nome: string; icone: ReactNode; marcado?: boolean; desligado?: boolean; soIcone?: boolean; aoTocar: () => void }>
  Risco: FC
  /** O fundo do painel de Ajustes. Vai antes do conteúdo, dentro dele. */
  Fundo: FC
}

/**
 * `montando`: o vidro é desenhado escondido, e quem aparece é a versão simples. `ensaio`: ainda escondido, o menu
 * abre e fecha uma vez, porque a primeira abertura é bem mais cara que as outras.
 */
export type Cena = { fase: 'fora' | 'montando' | 'vidro'; ensaio: boolean; pecas: Pecas | null }
export const cena = criarLoja<Cena>({ fase: 'fora', ensaio: false, pecas: null })

/** A tela inicial comum, sem nada no lugar dela. É só aqui que há vidro: não há sobre sites, abas nem páginas. */
export const naTelaInicial = () => abas.ler().vista === 'inicio' && !estaAnonimo(abas.ler()) && config.ler().modo === 'navegador' && !aberto.ler().grade

export const useNaTelaInicial = () => {
  const inicio = usar(abas, (e) => e.vista === 'inicio' && !estaAnonimo(e))
  const navegador = usar(config, (c) => c.modo === 'navegador')
  const grade = usar(aberto, (a) => a.grade)
  return inicio && navegador && !grade
}

/** Se quem está à vista é o vidro. Então a tela não mostra a versão simples. */
export function useVidroAVista() {
  const vidro = usar(cena, (c) => c.fase === 'vidro')
  return useNaTelaInicial() && vidro
}

const Conjunto = createContext<Pecas | null>(null)
/** As peças de vidro, para quem está dentro do `ConjuntoDeVidro`. Fora dele, `null`: é a versão simples. */
export const usePecas = () => useContext(Conjunto)

/** O fundo de vidro do painel de Ajustes, ou `null` para a tela inteira de sempre. */
export function usePainelDeVidro() {
  const vidro = useVidroAVista()
  const pecas = usar(cena, (c) => c.pecas)
  return vidro ? pecas : null
}

/**
 * As barras da tela inicial, em vidro. Ficam montadas enquanto o vidro vale: com um site aberto, só somem, com o
 * desenho já feito, e voltam sem refazer nada. O que está aqui dentro é sempre da tela inicial, mesmo sem ela à vista.
 */
export function ConjuntoDeVidro({ children }: { children: ReactNode }) {
  const { fase, pecas } = usar(cena, (c) => c)
  const aVista = useVidroAVista()
  if (!pecas) return null
  return (
    <Conjunto value={pecas}>
      <div data-vidro="" data-oculto={fase === 'montando' || undefined} data-guardado={(fase === 'vidro' && !aVista) || undefined} inert={!aVista}>
        {children}
      </div>
    </Conjunto>
  )
}

// ------------------------------------------------------------- o começo

/** Que o aparelho não aguentou. Fica guardado aqui, e não na configuração: não foi a pessoa que escolheu. */
const LEMBRANCA = 'vidro'
const lembrado = () => {
  try {
    return localStorage.getItem(LEMBRANCA) === 'lento'
  } catch {
    return false
  }
}
function lembrar(lento: boolean) {
  try {
    if (lento) localStorage.setItem(LEMBRANCA, 'lento')
    else localStorage.removeItem(LEMBRANCA)
  } catch {
    // Sem onde guardar, o app mede de novo na próxima abertura.
  }
}

const CONSULTAS = {
  menosMovimento: ['(prefers-reduced-motion: reduce)'],
  maisContraste: ['(prefers-contrast: more)', '(prefers-reduced-transparency: reduce)'],
  coresProprias: ['(forced-colors: active)'],
} as const satisfies Record<keyof Sistema, readonly string[]>

/**
 * Decide se o vidro vale e, valendo, vai buscá-lo depois que a primeira tela apareceu. `aoTrocar`: o app acabou de
 * passar para a versão simples sozinho, e precisa contar.
 */
export function comecarVidro(aoTrocar: () => void) {
  const consultas = Object.entries(CONSULTAS).map(([nome, textos]) => [nome, textos.map((t) => matchMedia(t))] as const)
  let lento = lembrado()
  let placa: Placa = 'boa'
  let escolha = config.ler().vidro
  let buscando = false

  const acertar = () => {
    const { estilo, vidro, animacoes } = config.ler()
    // A pessoa mexeu na chave: o que o app achou antes não vale mais.
    if (vidro !== escolha) {
      escolha = vidro
      if (placa === 'fraca') placa = 'boa'
      if (lento) lembrar((lento = false))
    }
    const sistema = Object.fromEntries(consultas.map(([nome, lista]) => [nome, lista.some((c) => c.matches)])) as Sistema
    vidroLigado.mudar(decidir({ estilo, vidro, animacoes, sistema, lento, placa }))
    if (!vidroLigado.ler().ligado || buscando) return
    buscando = true
    requestAnimationFrame(() =>
      setTimeout(() => {
        import('./regente').then(
          ({ reger }) =>
            reger({
              aoTravar() {
                if (config.ler().vidro !== 'auto') return
                lembrar((lento = true))
                acertar()
                aoTrocar()
              },
              semPlaca(qual) {
                placa = qual
                acertar()
              },
            }),
          // Sem o código, fica a versão simples. Na próxima mudança, tenta de novo.
          () => (buscando = false),
        )
      }, 60),
    )
  }
  config.ouvir(acertar)
  for (const [, lista] of consultas) for (const c of lista) c.addEventListener('change', acertar)
  acertar()
}

/** Dentro do `ConjuntoDeVidro`, a aba da barra é sempre nenhuma: ele só existe para a tela inicial. */
export const useDentroDoVidro = () => usePecas() !== null

/** Chama `f` só quando `valor` muda, e não ao montar. */
export function useAoMudar<T>(valor: T, f: (antes: T) => void) {
  const antes = useRef(valor)
  useEffect(() => {
    if (Object.is(antes.current, valor)) return
    const era = antes.current
    antes.current = valor
    f(era)
  })
}
