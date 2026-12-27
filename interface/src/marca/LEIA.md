# Marca

| Arquivo | Exporta | Uso |
|---|---|---|
| `Marca.tsx` | `Marca` | o nome inteiro, na tela inicial e na primeira abertura |
| `cobra.ts` | `preparar` | a logo: a cobra em Q, e o caminho dela até os três pontinhos. Quem mostra é `pecas/SimboloDoMenu.tsx` |
| `Faixas.tsx` | `Faixas` | fundo da tela inicial. Recebe `deitado`, `margens` (do evento `margens`) e a `Marca` como filho. Ocupa o elemento pai, que precisa de `relative` e altura |
| `icones.tsx` | os ícones abaixo | aceitam `className`; sem ela, 20 px |

`Marca` pega a cor do texto em volta e aceita `width`. Os fios dela são `--color-creme`: use sobre palha.

## Ícones

Grade de 24, traço de 2,2, pontas redondas, cor do texto. Nenhum tem nome para o leitor de tela: o botão em volta leva `aria-label`.

- **Navegação:** Voltar, Avancar, Recarregar, Parar, Inicio, Buscar, Fechar, Menu, AbrirFora
- **Abas:** Abas (com `total`, mostra o número), NovaAba, AbaAnonima
- **Guardados:** Favorito, FavoritoCheio, Historico, Downloads, Arquivo, Pasta, Apagar
- **App:** Ajustes, Funcoes, Idioma, Ligado, Desligado
- **Segurança e permissões:** Cadeado, SemCadeado, Aviso, Camera, Microfone, Local
- **Uso geral:** Mais (sinal de +), MaisOpcoes (três pontos), Seta (abre outra tela), Certo (item escolhido)

`Parar` é para interromper a página ou um download. `Fechar` é para tirar algo da tela.

Os ícones do app e a `Marca` nascem de `cobra.ts`. Depois de mexer nele, rode `ferramentas/logo/gerar.py`. Até 48 px vale o desenho miúdo, sem fios, olhos e língua.
