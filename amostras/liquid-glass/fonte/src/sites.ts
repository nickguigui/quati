import { paginaDaAba, type Navegacao } from './navegacao'
import type { Tom } from './rabo'

export type Site = {
  id: string
  nome: string
  endereco: string
  tom: Tom
  titulo: string
  resumo: string
  lista?: { titulo: string; linhas: [string, string][] }
  texto: string[]
}

// Sites inventados, só para a amostra. Nenhum deles existe.
export const SITES: Site[] = [
  {
    id: 'receitas',
    nome: 'Receitas',
    endereco: 'receitas.exemplo',
    tom: 'cafe',
    titulo: 'Bolo de fubá com erva-doce',
    resumo: 'Rende 12 pedaços. Fica pronto em 50 minutos.',
    lista: {
      titulo: 'Ingredientes',
      linhas: [
        ['Fubá', '2 xícaras'],
        ['Farinha de trigo', '1 xícara'],
        ['Açúcar', '1 xícara e meia'],
        ['Leite', '1 xícara'],
        ['Óleo', 'meia xícara'],
        ['Ovos', '3'],
        ['Erva-doce', '1 colher de sopa'],
        ['Fermento', '1 colher de sopa'],
      ],
    },
    texto: [
      'Bata os ovos, o açúcar, o óleo e o leite até ficar liso. Junte o fubá e a farinha aos poucos e misture sem pressa.',
      'Coloque a erva-doce e, por último, o fermento. Mexa só até sumir na massa.',
      'Despeje em uma forma untada e leve ao forno médio, já quente, por cerca de 40 minutos. Se o palito sair limpo, está pronto.',
      'Espere amornar antes de desenformar. No dia seguinte ele fica ainda melhor, bem tampado.',
    ],
  },
  {
    id: 'horta',
    nome: 'Horta',
    endereco: 'horta.exemplo',
    tom: 'creme',
    titulo: 'O que plantar em cada estação',
    resumo: 'Para vaso, canteiro ou quintal.',
    lista: {
      titulo: 'Quando plantar',
      linhas: [
        ['Verão', 'quiabo, pimentão, manjericão'],
        ['Outono', 'cenoura, beterraba, salsinha'],
        ['Inverno', 'alface, couve, ervilha'],
        ['Primavera', 'tomate, abobrinha, coentro'],
      ],
    },
    texto: [
      'Regue cedo, antes do sol forte. A água à noite deixa a folha molhada por muito tempo e chama fungo.',
      'Folhas crescem com meia sombra. Tomate, pimentão e quiabo pedem sol direto por pelo menos seis horas.',
      'Cubra a terra com palha ou folha seca. Ela segura a umidade e o mato demora mais a aparecer.',
    ],
  },
  {
    id: 'viagem',
    nome: 'Viagem',
    endereco: 'viagem.exemplo',
    tom: 'palha',
    titulo: 'Trilha da cachoeira, passo a passo',
    resumo: 'Seis quilômetros, ida e volta. Nível fácil.',
    lista: {
      titulo: 'O caminho',
      linhas: [
        ['Portaria', 'quilômetro 0'],
        ['Ponte de madeira', 'quilômetro 1'],
        ['Mirante', 'quilômetro 2'],
        ['Cachoeira', 'quilômetro 3'],
      ],
    },
    texto: [
      'Comece até as 9h. A mata fecha às 17h e a volta leva cerca de uma hora e meia.',
      'Leve água, um lanche e calçado que possa molhar. Depois da ponte há um trecho de pedra lisa.',
      'Você pode encontrar quatis perto do mirante. Não dê comida e guarde o lanche na mochila fechada.',
    ],
  },
]

const limpo = (t: string) => t.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** O que foi digitado na barra abre um dos sites de exemplo ou uma página que explica a amostra. */
export function paginaDe(texto: string) {
  const t = limpo(texto).replace(/^https?:\/\//, '').replace(/\/$/, '')
  const site = SITES.find((s) => s.endereco === t || limpo(s.nome) === t)
  return site ? site.id : `busca:${texto.trim()}`
}

export function siteDe(pagina: string): Site {
  const achado = SITES.find((s) => s.id === pagina)
  if (achado) return achado
  const texto = pagina.replace(/^busca:/, '')
  return {
    id: pagina,
    nome: texto,
    endereco: texto,
    tom: 'ruivo',
    titulo: texto,
    resumo: 'Esta amostra não usa a internet.',
    texto: ['No navegador de verdade, um endereço abre o site, e um texto vai para a pesquisa.', 'Aqui, qualquer texto abre esta página. Toque em uma das páginas abaixo para ver como a barra fica sobre um site comprido.'],
  }
}

export const nomeDaAba = (a: Navegacao['abas'][number]) => (paginaDaAba(a) === 'inicio' ? 'Início' : siteDe(paginaDaAba(a)).nome)
