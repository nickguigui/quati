// O que o app sabe do vidro antes de ele chegar: se ele vale agora e onde as peças dele entram. É a única parte
// desta pasta que vai no começo do app. O resto só é buscado com o estilo Vidro e o vidro valendo.

import { createContext, useContext, type ComponentProps, type FC, type ReactNode } from 'react'
import { abas, estaAnonimo } from '../estado/abas'
import { config, mudarConfig } from '../estado/config'
import { criarLoja, usar } from '../estado/loja'
import { aberto } from '../estado/tela'
import { decidir, type Decisao, type Placa, type Sistema } from './decidir'

// ------------------------------------------------------------- se o vidro vale

/** O que vale agora, para a chave no menu e em Ajustes. Muda na hora da escolha, antes de o vidro aparecer. */
export const vidroLigado = criarLoja<Decisao>({ ligado: false, motivo: 'estilo', pode: false })

// ------------------------------------------------------------- onde ele entra

/** O lugar que sobra para o menu, a partir do botão. */
export type Lugar = { paraCima: boolean; espaco: number }

/** As peças de vidro. Cada tela usa um conjunto inteiro, este ou o dela, e nunca os dois juntos. */
export type Pecas = {
  /** Um corpo de vidro com botões dentro. */
  Capsula: FC<{ role?: 'navigation' | 'group'; className?: string; children: ReactNode }>
  /** O campo e o botão de limpar, que se solta como uma gota. O resto vai para o `<input>`. */
  Campo: FC<Omit<ComponentProps<'input'>, 'size' | 'value' | 'defaultValue' | 'onChange'> & { value: string; aoMudar: (texto: string) => void; sinal: ReactNode; limpar: string }>
  /** O botão do menu, com o símbolo que vira a logo, e o menu, que nasce dele. */
  Menu: FC<{ nome: string; children: (lugar: Lugar) => ReactNode }>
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

/** As peças para um painel sobre a tela inicial, ou `null` para a tela inteira de sempre. */
export function usePainelDeVidro(quer: boolean) {
  const vidro = useVidroAVista()
  const pecas = usar(cena, (c) => c.pecas)
  return quer && vidro ? pecas : null
}

/**
 * As barras da tela inicial, em vidro. Ficam montadas enquanto o vidro vale: com um site aberto, só somem, com o
 * desenho já feito, e voltam sem refazer nada. O que está aqui dentro é sempre da tela inicial, mesmo sem ela à vista.
 */
export function ConjuntoDeVidro({ children }: { children: ReactNode }) {
  const { fase, pecas } = usar(cena, (c) => c)
  const aVista = useVidroAVista()
  if (!pecas || fase === 'fora') return null
  return (
    <Conjunto value={pecas}>
      <div data-vidro="" data-oculto={fase === 'montando' || undefined} data-guardado={(fase === 'vidro' && !aVista) || undefined} inert={!aVista}>
        {children}
      </div>
    </Conjunto>
  )
}

// ------------------------------------------------------------- o começo

/** Que o aparelho não aguentou, e por quê. Fica guardado aqui, e não na configuração: não foi a pessoa que escolheu. */
const LEMBRANCA = 'vidro'
type Lembranca = 'lento' | 'placa'
const lembrado = () => {
  try {
    return localStorage.getItem(LEMBRANCA)
  } catch {
    return null
  }
}
function lembrar(porque: Lembranca | null) {
  try {
    if (porque) localStorage.setItem(LEMBRANCA, porque)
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

let deNovo = () => {}
/** A chave que liga o vidro. Serve também com "Ligado" já escolhido, quando o app tinha desistido: ele tenta de novo. */
export function usarVidro() {
  void mudarConfig({ vidro: 'ligado' })
  deNovo()
}

/**
 * Decide se o vidro vale e, valendo, vai buscá-lo depois que a primeira tela apareceu. `aoTrocar`: o app acabou de
 * passar para a versão simples sozinho, e precisa contar. Recebe por quê.
 */
export function comecarVidro(aoTrocar: (porque: Lembranca) => void) {
  const consultas = Object.entries(CONSULTAS).map(([nome, textos]) => [nome, textos.map((t) => matchMedia(t))] as const)
  let lento = lembrado() === 'lento'
  let placa: Placa = lembrado() === 'placa' ? 'falhou' : 'boa'
  let escolha = config.ler().vidro
  let buscando = false

  /** O que o app achou antes não vale mais. */
  const esquecer = () => {
    if (placa !== 'nenhuma') placa = 'boa'
    lento = false
    lembrar(null)
  }
  const contar = (porque: Lembranca, guardar = true) => {
    if (guardar) lembrar(porque)
    acertar()
    aoTrocar(porque)
  }
  const acertar = () => {
    const { estilo, vidro, animacoes } = config.ler()
    if (vidro !== escolha) {
      escolha = vidro
      esquecer()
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
                lento = true
                contar('lento')
              },
              semPlaca(qual) {
                placa = qual
                if (qual !== 'falhou') return acertar()
                // Com "Ligado", a próxima abertura tenta de novo: foi o que a pessoa pediu.
                contar('placa', config.ler().vidro === 'auto')
              },
            }),
          // Sem o código, fica a versão simples. Na próxima mudança, tenta de novo.
          () => (buscando = false),
        )
      }, 60),
    )
  }
  deNovo = () => {
    esquecer()
    acertar()
  }
  config.ouvir(acertar)
  for (const [, lista] of consultas) for (const c of lista) c.addEventListener('change', acertar)
  acertar()
}
