# Estilos

A interface importa um arquivo só: `import './estilos/index.css'`. Ele traz o Tailwind, a fonte, os tokens e o estilo de base.

Claro e escuro seguem o sistema sozinhos. Não use `dark:` para trocar cor: o mesmo nome já muda de valor. As cores, letras, raios, sombras, `ease-*` e `animate-*` de fábrica do Tailwind foram retirados, então `bg-white` ou `text-sm` não existem. O movimento fica em `movimento/molas.ts`.

## Cores (`bg-`, `text-`, `border-`, `fill-`...)

| Nome | Quando usar |
|---|---|
| `fundo` | atrás de tudo |
| `superficie` | barras, menus, painéis e telas inteiras, como Histórico e Funções |
| `campo` | caixa de texto e trilho das opções, em cima de `superficie` |
| `tocado` | véu de quem está sob o dedo, o mouse ou o teclado |
| `texto` / `quieto` | texto principal / texto de apoio |
| `apagado` | botão sem uso agora, trilho da chave desligada, borda de caixa de marcar. Nunca para texto que precisa ser lido |
| `risco` / `contorno` | linha entre itens / borda de uma peça. São enfeite: não podem ser o único sinal |
| `destaque` / `sobre-destaque` | botão principal, chave ligada, link, item escolhido / o que vai escrito em cima |
| `destaque-suave` | fundo do item escolhido |
| `perigo` / `sobre-perigo` | apagar e erro, sempre com palavra ou ícone junto |
| `veu` | escurece a tela atrás de um diálogo |
| `palha`, `ruivo`, `cafe`, `creme` e `sobre-...` | só desenho: faixas do rabo e capas |

**Trocar o destaque** é mudar uma variável, `--color-destaque`; o fundo suave sai dela. No claro ela precisa ser escura e no escuro, clara, com 4,5 de contraste sobre `campo`.

**Aba anônima:** ponha `data-anonima` no elemento que envolve as barras. Os mesmos nomes viram a paleta da noite, igual no claro e no escuro. Ponha também `bg-superficie` nele ou nas peças de dentro.

## Letra

| Classe | Uso | Peso |
|---|---|---|
| `text-nota` | 13 px: explicação, endereço, data | `font-normal` |
| `text-botao` | 15 px: botão, item de menu, opção | `font-semibold` |
| `text-corpo` | 16 px: texto corrido e o que se digita | `font-normal` ou `font-medium` |
| `text-titulo` | 20 px: título de painel e de parte da tela | `font-semibold` |
| `text-cabeca` | 28 px: título de tela inteira | `font-bold` |

A letra cresce com o texto ampliado do sistema; os espaços, não. Por isso use `min-h-`, nunca `h-`, em tudo que tem texto.

## Medidas

| Nome | Uso |
|---|---|
| `min-h-toque`, `min-w-toque`, `size-toque` | 48 px, o menor alvo de toque |
| `px-borda` | 16 px, distância da borda da tela |
| `p-1`, `gap-2`... | múltiplos de 4 px |
| `max-w-leitura` / `max-w-barra` | 560 px, telas de texto e listas / 1100 px, barras |
| `rounded-painel` | 24 px: menu, painel, diálogo |
| `rounded-item` | 18 px: item dentro do painel, com 6 px de folga em volta |
| `rounded-marca` | 7 px: caixa de marcar, contador de abas, ícone de site |
| `rounded-full` | botões e barras |
| `shadow-barra` | tudo que flutua: barra, menu, painel |
| `shadow-marca` | a pastilha da opção escolhida |

## Estados e variantes

- **Foco:** já vem pronto, com contorno de 3 px na cor do texto. Peça encostada na borda ou dentro de uma cápsula recebe também `foco-dentro`.
- **`deitado:`** tela deitada ou com 900 px ou mais.
- **Site aberto:** ponha `data-site` no `<html>`. O fundo da janela fica transparente no claro, no escuro e na aba anônima, porque no Android a interface fica por cima da página. Não dê fundo ao `<html>`, ao `<body>` nem ao elemento raiz: só as barras e os painéis têm cor.
- **Animações desligadas:** ponha `data-animacoes="completas"`, `"reduzidas"` ou `"desligadas"` no `<html>`. Em `desligadas`, nenhuma transição de CSS roda.

## Peças da amostra, com estes nomes

- **Barra:** cápsulas `bg-superficie shadow-barra rounded-full` de 48 px, sobre a página inicial. Sobre site, barra presa na borda, `bg-superficie` com linha `contorno`, e o campo em `bg-campo`, sem sombra.
- **Item de menu:** `min-h-toque px-3.5 gap-3 rounded-item text-botao font-semibold`; aceso, `bg-tocado`.
- **Chave:** trilho de 52 x 32, `bg-apagado` desligada e `bg-destaque` ligada. Bolinha `bg-superficie`. A linha inteira é o alvo de toque.
- **Opções lado a lado:** trilho `bg-campo rounded-painel p-1`; a escolhida, `bg-superficie shadow-marca`. Se o texto não couber em um idioma, vira lista de linhas com marca.
- **Lista:** linhas em `superficie` separadas por `risco`. Nada de um cartão por item.

## Contraste medido

O pior caso de cada um, no claro, no escuro e na aba anônima, sobre todos os fundos acima: texto 9,63; `quieto` 5,46; `destaque` 4,56; `perigo` 5,53; `sobre-destaque` 5,57; `apagado` 3,34.

A marca e os ícones têm o próprio guia em `../marca/LEIA.md`.
