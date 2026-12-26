# Marca

| Arquivo | Exporta | Uso |
|---|---|---|
| `Marca.tsx` | `Marca` | o nome inteiro, na tela inicial e na primeira abertura |
| `Logo.tsx` | `Logo` | só o Q, onde o nome não cabe |
| `Faixas.tsx` | `Faixas` | fundo da tela inicial. Recebe `deitado`, `margens` (do evento `margens`) e a `Marca` como filho. Ocupa o elemento pai, que precisa de `relative` e altura |
| `icones.tsx` | os ícones abaixo | aceitam `className`; sem ela, 20 px |

`Marca` e `Logo` pegam a cor do texto em volta (`text-sobre-palha` sobre palha, `text-texto` no resto) e aceitam `width`.

## Ícones

Grade de 24, traço de 2,2, pontas redondas, cor do texto. Nenhum tem nome para o leitor de tela: o botão em volta leva `aria-label`.

- **Navegação:** Voltar, Avancar, Recarregar, Parar, Inicio, Buscar, Fechar, Menu, AbrirFora
- **Abas:** Abas (com `total`, mostra o número), NovaAba, AbaAnonima
- **Guardados:** Favorito, FavoritoCheio, Historico, Downloads, Arquivo, Pasta, Apagar
- **App:** Ajustes, Funcoes, Idioma, Ligado, Desligado
- **Segurança e permissões:** Cadeado, SemCadeado, Aviso, Camera, Microfone, Local
- **Uso geral:** Mais (sinal de +), MaisOpcoes (três pontos), Seta (abre outra tela), Certo (item escolhido)

`Parar` é para interromper a página ou um download. `Fechar` é para tirar algo da tela.

O ícone do app nasce do mesmo desenho: `app/icons/icone.svg`, e `icone-pequeno.svg` até 48 px.
