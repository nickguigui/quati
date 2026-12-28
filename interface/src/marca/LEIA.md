# Marca

| Arquivo | Exporta | Uso |
|---|---|---|
| `Marca.tsx` | `Marca` | o nome inteiro, na tela inicial e na primeira abertura |
| `cobra.ts` | `preparar` | a logo: a cobra em Q, e o caminho dela até os três pontinhos. Quem mostra é `pecas/SimboloDoMenu.tsx` |
| `Fundo.tsx` | `Fundo` | fundo da tela inicial, no estilo em uso. Recebe `deitado`, `margens` (do evento `margens`) e a `Marca` como filho. Ocupa o elemento pai, que precisa de `relative` e altura |
| `Faixas.tsx` | `Faixas` | o fundo do Vidro, com as mesmas propriedades. Fora daqui, use `Fundo` |
| `Palco.tsx` | `Palco` | a medida da tela e o lugar do nome, iguais em todos os fundos |
| `arte.ts` | `artePronta`, `useArte` | carrega o fundo e os ícones do estilo em uso, e só dele |
| `console.tsx`, `pontos.tsx`, `estudio.tsx` | `Desenho` | o desenho de cada estilo |
| `pixels.ts` | `pixels` | os ícones do Console |
| `rabo.ts` | `aneis`, `bordasDoRabo`, `rabo` | as contas do rabo: em leque no Vidro, solto no Pontos e no Estúdio |
| `icones.tsx` | os ícones abaixo | aceitam `className`; sem ela, 20 px |

`Marca` pega a cor do texto em volta e aceita `width`. Os fios dela são `--color-creme`: no Vidro, use sobre palha; nos outros estilos, sobre `fundo`.

## O fundo de cada estilo

É sempre o rabo da cobra, contado de quatro jeitos. Todos são parados e se desenham uma vez por tamanho de tela.

| Estilo | Desenho |
|---|---|
| Vidro | faixas pintadas que atravessam a tela |
| Console | a cobra inteira em pixels, dobrando em ângulo reto, com a cabeça no fim |
| Pontos | o rabo em retícula: o tamanho do ponto faz o tom. Um anel vermelho |
| Estúdio | o rabo em linhas, com nós, alças e um anel selecionado, sobre as guias que passam pelo nome |

Enquanto o desenho não chega, a tela fica no `fundo` liso, com o nome já no lugar. Para não haver esse instante ao abrir o app, espere `artePronta()` depois de ler a configuração e antes da primeira pintura.

## Ícones

Grade de 24, traço de 2,2 (1,8 no Estúdio), pontas redondas, cor do texto. Nenhum tem nome para o leitor de tela: o botão em volta leva `aria-label`.

- **Navegação:** Voltar, Avancar, Recarregar, Parar, Inicio, Buscar, Fechar, Menu, AbrirFora
- **Abas:** Abas (com `total`, mostra o número), NovaAba, AbaAnonima
- **Guardados:** Favorito, FavoritoCheio, Historico, Downloads, Arquivo, Pasta, Apagar
- **App:** Ajustes, Funcoes, Idioma, Ligado, Desligado
- **Segurança e permissões:** Cadeado, SemCadeado, Aviso, Camera, Microfone, Local
- **Uso geral:** Mais (sinal de +), MaisOpcoes (três pontos), Seta (abre outra tela), Certo (item escolhido)

No Console, cada um vira um desenho de 11 por 11 em `pixels.ts`, com o mesmo nome e o mesmo uso. O tamanho é sempre de 2, 3 ou 5 px por quadradinho (22, 33 ou 55 px), para nenhum sair borrado. Ícone novo precisa dos dois desenhos; sem o de pixels, aparece o de traço.

`Parar` é para interromper a página ou um download. `Fechar` é para tirar algo da tela.

Os ícones do app e a `Marca` nascem de `cobra.ts`. Depois de mexer nele, rode `ferramentas/logo/gerar.py`. Até 48 px vale o desenho miúdo, sem fios, olhos e língua.
