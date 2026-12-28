# Fase 1: contrato entre as partes

O `PROGRESSO.md` diz o que fazer e por quê. Este arquivo diz como as partes conversam, para todos trabalharem ao mesmo tempo. Quem precisar mudar algo daqui avisa o CEO antes; ninguém muda sozinho.

## Entrega

Navegador básico em APK e instalador do Windows: abas, favoritos, histórico, downloads, aba anônima, pesquisa, player de HTML, tela Funções com três pacotes, base das animações, seis idiomas, primeira abertura (idioma, pesquisa e funções) e suspensão simples de abas.

Fora desta fase: quatro estilos, temas, sons, posições da barra e barra que some ao rolar (Fase 2); grupos, importação e barra lateral (Fase 3).

Versão de teste até existir a chave definitiva: identificador `app.prova.fase1`, nome "Qoto Teste", assinada com `prova/chave-descartavel/prova.p12`.

## Quem mexe onde

| Papel | Pastas |
|---|---|
| CEO | `*.md`, `Cargo.toml` da raiz, `paginas/src/` menos `windows/`, `paginas/permissions/`, `paginas/build.rs` |
| Back-end núcleo | `nucleo/`, `app/` menos o que está abaixo |
| Back-end Android | `paginas/android/`, `app/gen/android/`, `app/package.json` |
| Back-end Windows | `paginas/src/windows/` |
| Front-end | `interface/`, menos `interface/src/estilos/` e `interface/src/marca/`; `idiomas/pt-BR.json` |
| Design | `interface/src/estilos/`, `interface/src/marca/`, `app/icons/`; depois do Front-end, os seis arquivos de `idiomas/` |
| GitHub | `.github/` |

`prova/` fica como está e precisa continuar compilando: é a rede de segurança do isolamento.

## O que o dono já decidiu sobre a tela

- A base é a amostra em `amostras/liquid-glass/`, que o dono aprovou. Nesta fase vale o visual da versão simples dela, sem vidro.
- Nada de favoritos, notícias ou receitas de exemplo. Tela inicial vazia é vazia.
- O Voltar do Android fecha o que estiver aberto, depois volta a página, depois vai ao início, e só então sai.
- O que se mexe pouco fica no menu, não solto na tela.
- Claro e escuro seguem o sistema. Escolher o tema chega na Fase 2.

## Regras que valem para todos

- Site nunca manda no app. Texto que vem de site (título, endereço, aviso, nome de arquivo) é dado: vai para a tela como texto, nunca como HTML, e nunca vira caminho ou comando.
- O Rust devolve código de erro (`endereco_recusado`), nunca frase. Quem traduz é a interface.
- Desligar uma função para tudo dela: timers, rede, tarefas, tela e memória. Os dados ficam no banco.
- Nada de botão falso. O que ainda não existe aparece como "chega depois", sem chave.
- Aba anônima não grava histórico, aba, ícone nem download no banco.
- O app definitivo não inclui a permissão `paginas:prova` nem a feature `prova`.

## Comandos do plugin (`plugin:paginas|...`)

Já existem: `ouvir`, `abrir`, `trocar`, `fechar`, `navegar`, `voltar`, `recarregar`, `layout`, `areas`, `margens`, `informacoes`, `memoria`, `limpar_dados`, `sair`, `menu_abrir`, `menu_fechar`.

Novos ou mudados:

| Comando | Dados | Devolve |
|---|---|---|
| `abrir` | `url`, `anonima?`, `fundo?` | `{aba}`. `fundo` abre sem trocar de aba. Erros: `endereco_recusado`, `sem_suporte` (anônima), `motor_antigo` |
| `avancar`, `parar` | `aba` | `{}` |
| `suspender` | `aba` | `{}`. Solta a memória e guarda endereço, histórico da aba e rolagem. `trocar` traz de volta. A aba ativa não suspende |
| `foto` | `aba`, `largura` | `{foto}` em `data:image/jpeg`, para a animação da aba. Vazio se não der |
| `responder` | `pedido`, `sim`, `texto?` | `{}`. Resposta a um evento `pedido` |
| `baixa_cancelar`, `baixa_abrir` | `id` | `{}`. `baixa_abrir` abre o arquivo pronto no programa do sistema |
| `motor_atualizar` | | `{}`. Abre a página do WebView na Play Store |
| `barra_do_sistema` | `escura` | `{}`. `true` quando o fundo atrás do relógio é escuro: os ícones do sistema ficam claros. Antes da primeira chamada, seguem o tema do aparelho. No Windows não faz nada |
| `esconder_miniatura` | `sim` | `{}`. `true` enquanto a interface mostra algo anônimo que não é a página: a grade com aba anônima ou o início anônimo. A miniatura dos apps recentes fica em branco. Com página anônima na frente, o plugin já faz isso sozinho. No Windows não faz nada |

Só para o Rust do `app/`, sem comando para a interface, porque levam caminho de arquivo:

| Método de `Paginas<R>` | Para quê |
|---|---|
| `escolher_arquivo()` | abre o seletor (.html, .htm, .zip) e copia o escolhido para uma pasta do app. Devolve `Option<Arquivo { caminho, nome }>` |
| `arquivo_recebido()` | o arquivo que chegou pelo "Abrir com", uma vez só |
| `abrir_local(id, pasta, inicio)` | abre uma aba que lê só aquela pasta, em `https://<id>.local.qoto.invalid/`. `id` tem 32 letras e números em hexadecimal |

`inicio` é o caminho relativo cru, com `/` (ex.: `meu site/página #1.html`); quem monta o endereço codifica. `Arquivo.caminho` é sempre uma cópia, porque o núcleo apaga depois de usar.

**HTML local:** cada arquivo tem origem própria e só a aba que o abriu recebe os arquivos dele. Nenhum outro site, nem outra aba local, consegue ler esse endereço. Links para a internet saem dessa aba para uma aba comum.

**Motor antigo:** com `plugins.paginas.exigirProcessoSeparado` ligado no `tauri.conf.json`, `abrir` devolve `motor_antigo` se sites e interface dividiriam o processo (sem `MULTI_PROFILE`). A interface explica e oferece `motor_atualizar`. O app de prova não liga isso. É a recomendação do CEO, e o dono ainda pode mudar.

## Eventos do plugin (canal de `ouvir`, sempre com `tipo`)

`ouvir` devolve as margens mais `ativa` e `lista` (números das abas, na ordem em que abriram). Se `lista` não vier vazia, a interface recomeçou e essas abas continuam vivas. As que a pessoa ainda não abriu só existem no banco: espere o `pagina` que chega de cada aba viva, junte com `abas_ler` e só então chame `abas_guardar`, que troca a lista inteira.

| `tipo` | Campos |
|---|---|
| `margens` | `cima`, `baixo`, `esquerda`, `direita`, `teclado` |
| `abas` | `ativa`, `lista` |
| `pagina` | `aba`, `url`, `titulo`, `podeVoltar`, `podeAvancar`, `carregando`, `progresso` (0 a 1), `segura`, `anonima`, `erro` (código ou ausente), `som` (só onde o sistema informa) |
| `icone` | `aba`, `dados` (`data:image/png`, até 64x64) |
| `pedido` | `pedido`, `aba`, `origem`, `especie`, `texto?`, `valor?` |
| `pedidoCancelado` | `pedido` |
| `baixa` | `id`, `aba`, `nome`, `url`, `recebido`, `total` (-1 se não souber), `estado`, `anonima` |
| `arquivoRecebido` | nada. A interface chama `html_pendente` |
| `voltar` | botão ou gesto Voltar do Android |
| `telaCheia` | `ligada`, `dominio` |
| `caiu` | `aba`, `quebrou` |

- `especie`: `aviso`, `confirma`, `pergunta`, `sairDaPagina`, `camera`, `microfone`, `cameraMicrofone`, `local`, `externo`.
- Em `externo`, `texto` é o endereço (ex.: `tel:+55...`) e `valor` é o pacote do app, se o link disse qual.
- `estado` da baixa: `andando`, `pronta`, `falhou`, `cancelada`.
- `som` existe no Windows. No Android, o WebView não informa se a página toca som, e o campo não vem: a aba só não suspende quando está ativa ou baixando algo.
- Um `pedido` só vale para a aba ativa. De aba em segundo plano, é negado na hora. Trocar, navegar ou fechar cancela.
- Certificado inválido nunca abre: vira `pagina` com `erro: "certificado"`. Outros: `sem_internet`, `nao_encontrado`, `demorou`, `falhou`.
- O `id` da `baixa` nunca se repete, nem entre uma abertura do app e outra: o contador começa nos segundos desde 1970.
- Permissão vale só para aquela visita. Nada fica gravado nesta fase.

## Comandos do app (`invoke("...")`)

| Comando | Dados | Devolve |
|---|---|---|
| `config_ler` | | `Config` |
| `config_mudar` | só os campos que mudam | `Config` inteira |
| `funcoes_listar` | | `Funcao[]` |
| `funcao_ligar` | `id`, `ligada` | `Funcao[]` |
| `pacote_aplicar` | `pacote`: `simples`, `completo`, `zen` | `Funcao[]` |
| `funcoes_padrao` | | `Funcao[]` |
| `destino` | `texto` | `{tipo: "abrir" ou "pesquisar", url}` |
| `favoritos_listar`, `favorito_criar`, `favorito_mudar`, `favorito_remover` | `url`, `titulo`, `id` | lista ou item |
| `historico_registrar`, `historico_listar`, `historico_remover`, `historico_limpar` | `url`, `titulo`; `busca`, `antesDe`, `limite`; `id`; `desde` | lista ou `{}` |
| `baixas_registrar`, `baixas_listar`, `baixa_esquecer` | campos do evento `baixa`; `id` | lista ou `{}` |
| `abas_guardar`, `abas_ler` | `[{url, titulo, ativa}]` | lista |
| `html_escolher`, `html_pendente` | | `Recente` ou `null`; já abre a aba |
| `recentes_listar`, `recente_abrir`, `recente_remover` | `id` | lista ou `{aba}` |
| `avisos_ler` | | `string[]`, uma vez só. Hoje só `banco_refeito`: o banco estava estragado, foi guardado ao lado, e o app começou outro |

Os dados vão soltos no objeto: `config_mudar({idioma: "en"})`, `abas_guardar({abas: [...]})`, `baixas_registrar(evento)`.

- Favorito `{id, url, titulo, criado}`; histórico `{id, url, titulo, quando}`; baixa `{id, nome, url, recebido, total, estado, quando}`. Datas em milissegundos.
- `favorito_criar` e `favorito_mudar` devolvem o item; `favorito_remover`, `recente_remover` e `abas_guardar`, a lista; registrar, limpar, esquecer e remover do histórico, `{}`.
- `antesDe` e `desde` são milissegundos. Para a próxima página, passe o `quando` do último item.
- Função desligada recusa os comandos dela com `funcao_desligada`, menos os que apagam: remover e limpar funcionam sempre, porque a pessoa pode desligar o histórico e ainda querer apagar o que ficou.
- Comandos rodam em paralelo. A interface espera um `abas_guardar` responder antes de mandar o próximo, senão o mais velho pode chegar por último.
- `anonima` e `suspender_abas` são comandos do plugin, que pergunta ao app antes: desligadas, `abrir` com `anonima` e `suspender` também respondem `funcao_desligada`.
- Limpar o histórico inteiro (sem `desde`) apaga também um banco estragado guardado ao lado.
- Ids das funções: `abas`, `favoritos`, `historico`, `downloads`, `anonima`, `player_html`, `sugestoes`, `grupos_abas`, `barra_lateral`, `importacao`, `zen`, `som_ambiente`, `lembretes`, `painel_desempenho`, `limitadores`, `suspender_abas`, `ia`, `efeitos_sonoros`, `vibracao`, `barra_some`. Dependem de `abas`: `anonima`, `suspender_abas`, `grupos_abas`.
- Erros a traduzir, além dos do plugin: `funcao_desligada`, `funcao_indisponivel`, `nao_encontrado`, `favorito_repetido`, `sem_espaco`, `banco_indisponivel`, `arquivo_recusado`, `arquivo_grande`, `zip_invalido`, `zip_perigoso`, `zip_grande`, `zip_com_senha`, `zip_sem_html`, `falha_interna`.

```ts
type Config = {
  idioma: "sistema" | "pt-BR" | "en" | "es" | "fr" | "de" | "ru";
  busca: "duckduckgo" | "google";
  animacoes: "completas" | "reduzidas" | "desligadas";
  modo: "navegador" | "player";
  primeiraVez: boolean;
};
type Funcao = {
  id: string;
  ligada: boolean;
  disponivel: boolean;      // false: aparece como "chega depois"
  depende: string[];
  pacotes: ("simples" | "completo" | "zen")[]; // em quais vem ligada
};
type Recente = { id: string; nome: string; aberto: number; aba?: number };
```

Funções disponíveis nesta fase: `abas`, `favoritos`, `historico`, `downloads`, `anonima`, `player_html`, `suspender_abas`, `vibracao`. As outras da tabela do `PROGRESSO.md` entram na lista com `disponivel: false`.

## Animações

- Um arquivo só de molas, `interface/src/movimento/molas.ts`, com os valores do `PROGRESSO.md`. Nenhum tempo solto em componente.
- Base desta fase: menu nasce do botão; aba cresce até virar página, usando `foto`; toque responde na hora; tudo pode ser interrompido.
- Reduzidas: só aparece e some. Desligadas: nenhum movimento. O sistema com "menos movimento" conta como reduzidas.

## Pronto quando

1. Compila sem aviso no Linux, Android e Windows, e os testes passam.
2. As provas da Fase 0 continuam passando.
3. Provas novas no emulador e no Windows: origem do HTML local, .zip malicioso, download, permissão negada em segundo plano, aba anônima sem rastro, cada função ligada e desligada, vários `window.open` em um toque.
4. Nenhuma chave faltando nos seis idiomas, e as telas cabem em alemão e russo.
5. O Supervisor aprova, o RH avalia, e o APK é baixado pelo link público e conferido.
