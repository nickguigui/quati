# Estilos

A interface importa um arquivo só: `import './estilos/index.css'`. Ele traz o Tailwind, as fontes, os tokens (que são o estilo Vidro), a base e os outros três estilos, que entram com `data-estilo` no `<html>`.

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

**Trocar o destaque** é mudar duas variáveis no `<html>`, `--color-destaque` e `--color-sobre-destaque`; o fundo suave, o contorno e o texto saem delas. A aba anônima e os desenhos não mudam. No claro ela precisa ser escura e no escuro, clara, com 4,5 de contraste sobre `campo`.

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
| `rounded-painel` | menu, painel, diálogo. 24 px no Vidro |
| `rounded-item` | item dentro do painel, com 6 px de folga em volta. 18 px no Vidro |
| `rounded-marca` | caixa de marcar, contador de abas, ícone de site. 7 px no Vidro |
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

## Os quatro estilos

| | Vidro | Console | Pontos | Estúdio |
|---|---|---|---|---|
| Fundo, superfície e campo no claro | `tokens.css` | `#e6e4da` `#f4f2ea` `#dcdacd` | `#efefef` `#ffffff` `#e8e8e8` | `#e5e5e5` `#fbfbfb` `#e8e8e8` |
| Os mesmos no escuro | `tokens.css` | `#111310` `#1c1f1a` `#2b2f28` | `#000000` `#121212` `#242424` | `#191919` `#212121` `#2d2d2d` |
| Os mesmos na aba anônima | `tokens.css` | `#06181c` `#0d262c` `#1b3a42` | `#0d0304` `#1c090b` `#331317` | `#161009` `#221a10` `#33281a` |
| Destaque no claro / no escuro | tijolo / laranja | `#bef23c` nos dois | preto / branco | grafite / quase branco |
| Destaque na aba anônima | verde-água | ciano `#6fe3e8` | vermelho `#ff7a80` | âmbar `#f2bd6b` |
| Letra | Onest | Lexend; em russo, Onest | Onest, com os títulos de tela em Doto; em russo, Handjet | Onest |
| Raio do painel, do item, da marca e das barras | 24, 18, 7 e cápsula | 6, 4, 2 e 4, em degrau | 24, 18, 6 e cápsula | 15, 10, 5 e 12 |
| O que flutua tem | sombra e contorno | contorno de 2 px e a borda de baixo grossa, como tecla | só o contorno de 1 px | fio de luz em cima e sombra |

- **Console:** sem degradê e sem desfoque. No claro, o verde só entra cheio, com letra e contorno escuros; em letra e ícone vale `--traco`, que é escuro. O canto em degrau é `corner-shape`, que só existe do Chrome 139 em diante; antes disso, o canto é redondo e pequeno.
- **Pontos:** o vermelho é um só e fica para apagar, erro, carga e um anel do desenho. Doto só em `h1`: em letra pequena, em diálogo e em endereço os pontos atrapalham.
- **Estúdio:** nenhum cinza tem matiz. A única cor forte é a do rabo, no nome e no anel selecionado do desenho.

### O que um estilo pode mudar

Além das cores, letras e raios, cada estilo dá valor a estas variáveis, no `:root` dele **e** no `[data-anonima]` dele, porque saem de outras cores:

| Variável | O que é |
|---|---|
| `--traco` | o destaque em letra, ícone e contorno (`text-destaque`, `border-destaque`, `outline-destaque`) |
| `--mistura` | quanto do destaque entra no `destaque-suave` |
| `--sombra-barra`, `--sombra-marca` | o que `shadow-barra` e `shadow-marca` desenham |
| `--sombra-destaque` | em volta do que é cheio de destaque |
| `--sombra-escolhido`, `--pintura-escolhido` | contorno e pintura do item escolhido |

`rounded-full` tem valor fixo no Tailwind, então o raio das barras e dos botões é uma regra em cada arquivo de estilo.

## Fontes

Todas têm licença OFL, com o texto ao lado, em `fontes/`. Só é lida a que alguma letra na tela pede: quem usa o Vidro nunca abre a Lexend, a Doto nem a Handjet.

| Fonte | Tamanho | Observação |
|---|---|---|
| Onest | 34 kB, e 16 kB das letras russas | |
| Lexend | 39 kB | sem letras russas |
| Doto | 6 kB | sem letras russas |
| Handjet | 4 kB | só as letras russas, com os eixos fixados em `wght` 430, `ELSH` 8 e `ELGR` 1, o ponto redondo que casa com a Doto no peso 900 |

## Contraste medido

O pior caso de cada um, por conta, sobre `fundo`, `superficie`, `campo` e `destaque-suave`. A linha do Vidro é da Fase 1 e não conta o `destaque-suave`.

| Estilo | texto | `quieto` | `traco` | `perigo` | `sobre-destaque` | `sobre-perigo` | `apagado` |
|---|---|---|---|---|---|---|---|
| Vidro, nos três temas | 9,63 | 5,46 | 4,56 | 5,53 | 5,57 | 7,02 | 3,34 |
| Console claro | 13,30 | 5,58 | 13,30 | 5,70 | 14,19 | 8,01 | 3,30 |
| Console escuro | 9,07 | 5,74 | 8,78 | 6,36 | 14,19 | 10,28 | 3,72 |
| Console anônima | 9,72 | 6,26 | 7,36 | 6,15 | 11,97 | 10,28 | 3,97 |
| Pontos claro | 16,16 | 5,99 | 16,16 | 5,62 | 19,80 | 6,89 | 3,22 |
| Pontos escuro | 13,64 | 6,86 | 14,87 | 6,58 | 19,80 | 8,76 | 3,82 |
| Pontos anônima | 14,81 | 8,19 | 6,70 | 8,56 | 7,99 | 10,20 | 3,80 |
| Estúdio claro | 13,96 | 6,01 | 13,96 | 5,75 | 17,58 | 7,25 | 3,41 |
| Estúdio escuro | 9,79 | 5,41 | 9,79 | 5,59 | 15,02 | 8,57 | 3,63 |
| Estúdio anônima | 11,34 | 6,60 | 7,74 | 6,46 | 10,82 | 9,03 | 3,78 |

Com o véu `tocado` por cima, o pior dos três estilos novos é 4,71, do `perigo` no Pontos escuro. O verde do Console tem 1,03 contra o fundo claro: quem mostra a peça é o contorno de 2 px, com 14,65.

A marca e os ícones têm o próprio guia em `../marca/LEIA.md`.
