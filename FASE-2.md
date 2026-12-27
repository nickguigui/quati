# Fase 2: contrato entre as partes

O `PROGRESSO.md` diz o que fazer e por quê, e o `FASE-1.md` continua valendo. Este arquivo diz só o que muda. Quem precisar mudar algo daqui avisa o CEO antes.

## Entrega

Quatro estilos, temas, cor de destaque, posição da barra, duas organizações, barra que some ao rolar, efeitos sonoros e a primeira abertura maior. Entram também a versão simples do vidro no menu e o que a Fase 1 deixou para depois: sobra de download no Windows, piscadas e tema chegando aos sites.

Fora desta fase: grupos, importação e barra lateral (Fase 3); zen e som ambiente (Fase 4).

## Quem mexe onde

| Papel | Arquivos |
|---|---|
| CEO | `*.md`, `nucleo/src/config.rs`, `interface/src/estado/`, `interface/src/ponte/`, integração |
| Design | `interface/src/estilos/`, `interface/src/marca/` |
| Front-end | `interface/src/telas/`, `pecas/`, `movimento/`, `funcoes/`, `vidro/`; textos novos em `idiomas/pt-BR.json` |
| Som | `interface/src/sons/`, `ferramentas/sons/` |
| Back-end | `nucleo/` menos o `config.rs`, `app/`, `paginas/` |
| Testador | `provas/`, `interface/testes/` |

Cada um trabalha na própria cópia do repositório, e o CEO junta. Um arquivo tem um dono por vez.

## Configurações novas

```ts
tema: "sistema" | "claro" | "escuro" | "horario";
noite: { de: number; ate: number };           // minutos do dia; pode virar o dia
estilo: "vidro" | "console" | "pontos" | "estudio";
vidro: "auto" | "ligado" | "simples";          // auto: o app mede e decide
destaque: "padrao" | "#rrggbb";
barra: "dividida" | "cima" | "baixo";
organizacao: "classica" | "enxuta";            // parecida com o Chrome / com o DuckDuckGo
sons: { volume: number; abas: boolean; menus: boolean; botoes: boolean; chaves: boolean; tema: boolean };
```

`volume` vai de 0 a 100. Quem liga e desliga o som inteiro é a função `efeitos_sonoros`, desligada em todos os pacotes. Valor que a versão não entende vale como o padrão.

## Como um estilo funciona

- `estado/tema.ts` escreve `data-tema` (`claro` ou `escuro`) no `<html>`, e `estado/estilo.ts` escreve `data-estilo`. Nenhuma peça pergunta o tema para escolher cor: usa os nomes de cor do `estilos/LEIA.md`, e o estilo muda os valores.
- Cada estilo é um arquivo em `estilos/`, com as cores do claro, do escuro e da aba anônima, a letra, os raios e a sombra. O `vidro` é o que já existe em `tokens.css`.
- O que não é valor, como o fundo da tela inicial, os ícones em pixel art e o carrossel, é carregado só quando o estilo está em uso.
- As molas de cada estilo ficam em `movimento/molas.ts`, com os tempos do `PROGRESSO.md`.
- Trocar de estilo ou de tema vale na hora, sem recarregar e sem mexer nas páginas abertas.
- Todo estilo funciona com qualquer barra, organização, idioma e tema.
- O contraste do `LEIA.md` vale em todos: 4,5 para texto e 3 para o que se toca.

**Vidro:** os componentes de `amostras/liquid-glass/fonte/src/components/` entram sem alteração. Só nos controles da tela inicial e nos menus. Sobre um site, barra simples. Nunca vidro e versão simples na mesma tela.

**Cor de destaque:** a pessoa escolhe uma cor, e o app ajusta a claridade até dar 4,5 de contraste no claro e no escuro. O matiz não muda.

## Comandos e eventos novos

| Onde | Nome | Dados | Para quê |
|---|---|---|---|
| plugin | `tema` | `escuro`: `true`, `false` ou `null` (segue o aparelho) | os sites veem o mesmo tema do app em `prefers-color-scheme` |
| plugin | evento `rolagem` | `aba`, `sentido`: `baixo`, `cima` ou `topo` | a barra que some. Só quando o sentido muda, nunca a cada quadro |
| plugin | campo `silencioso` em `informacoes`, e evento `silencioso` | `ligado` | efeito sonoro não toca com o celular no silencioso ou só vibrando |
| app | `som_escolher`, `som_ler`, `som_remover`, `sons_listar` | `tipo` | o MP3 da pessoa no lugar de um som do app: até 1 MB e 5 segundos. `som_ler` devolve os bytes, e a interface confere a duração. Se não aceitar, chama `som_remover` com `recusado`, e o MP3 de antes volta |

`tipo` é um dos seis sons: `abas_abrir`, `abas_fechar`, `menus`, `botoes`, `chaves`, `tema`. Nos Ajustes são cinco chaves, porque abrir e fechar aba ficam juntos.

**A barra que some é só do Android.** No Windows, o único jeito de saber da rolagem é um código ao lado da página, e a prova no Chromium mostrou que um site consegue calá-lo e manter a barra escondida. Lá a barra fica sempre na tela, e a função aparece sem chave.

**Regras do evento `rolagem`,** que só o motor consegue garantir:

1. Só conta a rolagem que a pessoa fez, com dedo, roda ou teclado, e o embalo dela. A de um script do site não conta: senão ele esconderia a barra e desenharia uma falsa no lugar.
2. Com a exploração por toque do leitor de tela ligada, `baixo` nunca é enviado.
3. Mudança de posição causada por `layout` não é sentido.
4. O motor esquece o último sentido quando a página muda, a aba muda ou as barras voltam, para a barra poder sumir de novo.
5. Quando `layout` muda `cima` por causa da barra que some, o texto não pula na tela.
6. Puxar a página para baixo, girar a roda para cima ou apertar a tecla de subir traz a barra de volta, mesmo que a página não role. Senão o site trocaria a página por uma caixa que rola por dentro, com uma barra falsa no alto, e a de verdade nunca mais voltaria.
7. O último `layout` vale mais que o último sentido enviado: se ele deixou a tela sem barra nenhuma, puxar ou subir envia `cima`. Um `baixo` pode cruzar com o `layout` da barra que voltava, e um site provoca isso com `pushState` e um script.

Do lado da interface, `cima` e `topo` sempre mostram a barra. `baixo` só esconde se vier da aba da frente, sem nada aberto, sem erro, sem pergunta e sem teclado.

Ao abrir no Windows, o app apaga os pedaços de download que um fechamento deixou pela metade. Só apaga o que ele mesmo anotou no banco como em andamento, e só se ninguém mexeu no arquivo desde então. Dados podem chegar entre a última anotação e a queda, então vale também um arquivo maior que o anotado e menor que o total, com a mesma data de criação. Na dúvida, o arquivo fica.

## Pronto quando

1. Compila sem aviso no Linux, Android e Windows, e os testes passam.
2. Todas as provas da Fase 1 continuam passando.
3. Provas novas: cada estilo no claro, no escuro e na aba anônima, em seis idiomas; cada barra com cada organização; site vendo o tema do app; barra que some e volta; som que não toca no silencioso; sobra de download apagada, sem tocar em arquivo da pessoa.
4. Ligar e desligar `efeitos_sonoros` e `barra_some` não deixa nada para trás.
5. Nenhuma tela sem captura olhada, crítica e revisão de acessibilidade.
6. O Supervisor aprova, o RH avalia, e o APK é baixado pelo link público e conferido.
