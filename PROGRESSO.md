# Qoto: plano e progresso

Navegador próprio para Android e computador, em Rust + Tauri 2, que também abre arquivos HTML.

**O que importa mais, nas palavras do dono:** "Ele foca mais em visual e performance. Pra provar que os dois podem ter a mesma coisa." Na dúvida entre duas soluções, vale a bonita que também seja leve, com o custo medido.

**Situação em 27/12/2026:** Fases 0 e 1 entregues, com todas as provas automáticas passando. Faltam os testes no celular do dono.
**Próximo passo:** Fase 2, em andamento, com o contrato em [FASE-2.md](FASE-2.md). O resultado dos testes no celular entra assim que o dono mandar.

## Como retomar em outra sessão

1. Leia este arquivo inteiro. A seção "Requisitos completos" é a especificação.
2. Confira a tabela "Fases" e a "Lista de pedidos" para saber onde parou.
3. Trabalhe no repositório `nickguigui/quati`, branch `claude/funny-franklin-4tgd4r`. Fale em português do Brasil.
4. No fim de cada fase: entregue algo testável e registre aqui. O dono liberou seguir sem esperar o ok (veja abaixo).
5. Atualize este arquivo a cada entrega.

### Autorização para seguir

Em 25/12/2026, antes de ficar um tempo sem internet, o dono escreveu: "Pode ir direto, totalmente" e "Só manda a amostra aí quando terminar e depois segue". Isso libera as próximas fases deste plano, em ordem, sem parar entre elas.

Continua esperando por ele, porque só ele pode fazer ou decidir:

- criar a chave definitiva, seguindo o `CHAVE.md`. Até lá, os APKs saem como versão de teste, em um app separado;
- os testes no celular: fluidez, login do Google, TalkBack, câmera e gestos;
- a licença do código;
- qualquer gasto, publicação em loja, conta nova ou envio para a branch `main`.

Uma fase só começa depois que as provas da anterior passarem.

## Fases

| Fase | Entrega | Situação |
|---|---|---|
| 0 | Prova do WebView separado no Android e no Windows | entregue em 25/12/2026; falta o teste no celular do dono |
| 1 | Navegador básico, player de HTML, base das animações, idiomas, liga/desliga, APK | entregue em 27/12/2026; falta o teste no celular do dono |
| 2 | Organização da tela, quatro estilos, temas, efeitos sonoros | em andamento desde 27/12/2026 |
| 3 | Grupos de abas, importação, barra lateral | não começou |
| 4 | Modo zen, som ambiente e controle de desempenho | não começou |
| 5 | IA para personalizar | não começou |
| 6 | Revisão geral, animações e traduções | não começou |

## Decisões

| Assunto | Decisão | Quem decidiu |
|---|---|---|
| Nome | Qoto. Antes era Quati, trocado a pedido do dono. O repositório continua com o nome antigo | dono, 26/12/2026 |
| Repositório | `nickguigui/quati`, público. O plano nasceu em `nickguigui/slaaaaaaa` | dono, 25/12/2026 |
| Licença do código | Em aberto. Sem licença de código aberto, não há login do ChatGPT no app (Fase 5) | dono decide até a Fase 5 |
| Pacote inicial | Simples. A primeira abertura mostra bem as opções Completo e Zen | dono, 25/12/2026 |
| Chave da Fase 0 | Descartável e pública, no repositório, só para o app de prova. Ninguém digita senha nesse app | dono, 25/12/2026 |
| Equipe a partir da Fase 1 | Nova divisão, com RH. Só entra quem tiver trabalho na fase | dono, 25/12/2026 |
| Efeitos sonoros | Fase 2. Desligados em todos os pacotes, inclusive no Completo | dono, 25/12/2026 |
| Som ambiente | Fase 4. Desligado de início. Link toca no player oficial do site; yt-dlp só no computador, instalado pelo usuário | dono, 25/12/2026 |
| Agentes na Fase 0 | Começou com a sessão principal e um Supervisor, só leitura. No fim, o dono pediu mais agentes: entraram Back-end Windows, Back-end Android e Design | dono, 25/12/2026 |
| Amostra do Liquid Glass | Feita na Fase 0, a pedido do dono, só para ver. Fica em `amostras/` e não faz parte do app | dono, 25/12/2026 |
| Tela inicial | Sem itens prontos como "Receitas" e "Notícias": eram só exemplo na amostra. O fundo de faixas fica | dono, 25/12/2026 |
| Botão Voltar do Android | Volta um passo: fecha o que está aberto, volta a página, volta à tela inicial. Só sai do app na tela inicial, sem nada aberto | dono, 25/12/2026 |
| Versão simples do vidro | Fica no menu, como o tema escuro, e não na tela inicial | dono, 25/12/2026 |
| APK da Fase 1 | Sai como "Qoto Teste", em app separado (`app.prova.fase1`), sem esperar pela chave. O dono cria a chave depois, com calma, pelo `CHAVE.md` | dono, 25/12/2026 |
| Quem assina a versão oficial | Só a branch `main`, no ambiente `publicar` do GitHub, com aprovação do dono a cada versão | técnica, revisão do Supervisor |
| WebView no Android | Plugin próprio em Kotlin, porque o Tauri não cria um segundo WebView ali | técnica |
| WebView de sites no computador | Criado direto pelo wry/WebView2, fora do gerenciador do Tauri | técnica |
| Identificador do app | `io.github.nickguigui.qoto`, que acompanha o nome novo; o anterior terminava em `quati` e nunca foi usado. Só entra na primeira versão assinada com a chave do dono. Antes disso, um app assinado com a chave de teste impediria a atualização. Depois dela, não muda mais | dono, 25/12/2026; final novo em 26/12/2026 |
| Vidro que trava | O app descobre sozinho que o aparelho não aguenta e troca para a versão simples, com animações leves. Se a pessoa religar o vidro, vale a escolha dela | dono, 25/12/2026 |
| Quarto estilo, Estúdio | Opção extra, inspirada no Photon Studio, o editor de fotos que o dono já usou de referência no OmniAnimate. Entra na Fase 2 com os outros; antes, na amostra. O nome Estúdio é provisório: Photon Studio é o produto de outra empresa | dono, 25/12/2026 |
| Favoritos | Ficam no menu de três pontinhos, em um grupo só deles. Nunca em uma barra embaixo das abas, como no Chrome, nem no computador | dono, 25/12/2026 |
| Botão do menu | Três pontinhos que viram a logo com uma animação ao abrir, como no Chrome, e voltam ao fechar | dono, 25/12/2026 |
| Logo | Coral: a cobra-coral dá uma volta em forma de Q, com a cabeça sobre a cauda. Vale para o ícone, os três pontinhos do menu e o Q do nome | dono, 27/12/2026 |
| Amostra 3 do vidro | Aprovada: "as animações estão muito boas". O vidro demora um pouco a entrar, e nesse tempo parece que falta algo; a Fase 2 resolve na abertura | dono, 25/12/2026 |
| Vidro em aparelho fraco ou sem animação | O estilo inteiro troca para uma versão simples. É uma exceção à skill, que pede para não criar substituto | dono, 25/12/2026 |

## Arquitetura

```
nucleo/      Rust puro: endereço, pesquisa, configurações, funções, .zip, importação, banco SQLite. Testes rodam sem celular.
app/         Tauri 2: comandos, janelas, cofre de chaves.
paginas/     Plugin dos WebViews de sites. Uma API em Rust; por baixo, Kotlin no Android,
             WebView2 no Windows, WebKitGTK no Linux.
interface/   React 19 + Tailwind 4. Nunca carrega conteúdo de sites.
idiomas/     Um arquivo por idioma. Gera também os textos nativos do Android e do instalador.
```

### O ponto crítico: dois WebViews

Conferido no código do Tauri 2.13.1 e do wry 0.58.2:

- `Window::add_child`, que cria um segundo WebView na janela, só compila para computador e exige a opção `unstable`.
- No Android, o wry guarda um WebView por tela, e as funções de posição e visibilidade não fazem nada. A documentação do wry marca WebView filho como não suportado.

Por isso:

- **Android:** o plugin cria os WebViews de sites direto em Kotlin, sem passar pelo Tauri. A interface fica em uma camada transparente por cima; o toque vai para o site ou para a interface conforme a área.
- **Windows:** o site abre em um WebView2 filho, criado sem o `add_child` do Tauri, porque o `add_child` coloca `__TAURI_INTERNALS__` dentro de toda página. Ele sempre fica por cima da interface, então menus que passem sobre a página precisam de outra técnica. A Fase 0 compara duas: um WebView2 transparente por cima, só do tamanho do menu, ou uma foto da página enquanto o menu está aberto.
- **Linux:** mesmo desenho, com WebKitGTK. O motor é outro, então alguns sites podem se comportar diferente.

### Isolamento dos sites

- O WebView de site não recebe ponte com o app: nem comando, nem objeto JavaScript, nem evento do Tauri.
- Um teste automático abre uma página hostil que tenta chamar os comandos por todos os caminhos conhecidos. Se um passar, ou se `window.__TAURI_INTERNALS__` existir na página, a compilação falha.
- HTML local não usa `file://`. Cada arquivo ou .zip ganha um endereço interno próprio, para não ler os dados de outro.
- Aba anônima usa um perfil separado, apagado ao fechar. No Android, isso depende da versão do WebView; sem suporte, o app avisa e não abre a aba.
- Android com motor novo (133, no emulador do Android 16): interface e sites ficam em processos separados. Quando uma página quebra, o app continua aberto. As abas dividem um processo entre si, então podem cair junto com ela.
- Android com motor antigo (113, no emulador do Android 14): não há perfis separados, e tudo fica em um processo só. Uma página que quebra derruba a interface. O app reabre sozinho e avisa, mas perde as abas. Os cookies dos sites e da interface também ficam juntos.
- **Risco no motor antigo:** com um processo só, um site que explore uma falha do motor chega à interface e, por ela, aos comandos do app. As provas não cobrem isso: elas mostram que o site não chama comandos por caminhos normais.
- **Decisão técnica da Fase 1, que o dono ainda pode mudar:** em motor sem processo separado, o app não abre sites. Ele explica o motivo e leva para a atualização do WebView, que é gratuita na Play Store. É uma linha no `tauri.conf.json`.
- Para a Fase 1: ao reabrir depois de uma queda, devolver as abas sem recarregar sozinho a página que causou a queda. A marca de "reabriu" não pode vir de outro app.
- Para a Fase 1, provas que faltam: vários `window.open` em um clique só, links para outros programas, freio contra reabrir em laço, recriação da tela e entrega real do arquivo escolhido.
- O app definitivo **não pode incluir a permissão `paginas:prova`**. No Android, ela é a única trava dos comandos de teste, como rodar JavaScript em um site.
- Tela cheia mostra sempre um aviso nativo com o domínio, para um site não imitar a barra de endereço.
- Para a Fase 1: cada arquivo HTML do dono é servido só para a aba que o abriu, com origem própria. Na Fase 0, as páginas de teste internas respondem a qualquer site, porque não têm nada de particular.

### Liga e desliga

- Uma lista única em Rust descreve cada função: nome, padrão, dependências, como iniciar e como parar.
- O código de cada função só é carregado quando ela liga. Ao desligar: para timers, som, rede e tarefas, some da tela e solta a memória. Os dados ficam no banco.
- Limite honesto: um pouco de código já lido pode ficar na memória até a interface recarregar. A interface pode recarregar sozinha sem mexer nas páginas abertas.
- Teste: cada função é ligada e desligada, e o teste conta timers, tarefas, sons e conexões. O número precisa voltar ao de antes.
- Sempre ligado: abrir páginas, barra de endereço, configurações e segurança.

| Função | Simples (padrão) | Completo | Zen |
|---|---|---|---|
| Abas (desligada, vira uma página só) | sim | sim | sim |
| Favoritos, histórico, downloads | sim | sim | sim |
| Aba anônima | sim | sim | sim |
| Player de HTML | sim | sim | sim |
| Sugestões | não | sim | não |
| Grupos de abas | não | sim | não |
| Barra lateral | não | sim | sim |
| Importação | sim | sim | sim |
| Modo zen: respiração, meditação, alongamento, timer, sons (botão geral + um por parte) | não | sim | sim |
| Som ambiente | não | não | não |
| Lembretes de pausa | não | não | não |
| Painel de desempenho | não | sim | não |
| Limitadores | não | não | não |
| Suspender abas paradas | sim | sim | sim |
| IA para personalizar | não | não | não |
| Efeitos sonoros (botão geral + um por tipo) | não | não | não |
| Animações | completas | completas | completas |
| Vibração | sim | sim | sim |
| Barra some ao rolar | sim | sim | sim |

Lembretes, limitadores, IA, efeitos sonoros e som ambiente só ligam quando o dono pede, em qualquer pacote.

### Animações

- Biblioteca Motion, com um único arquivo de molas para o app inteiro. A mola pode ser interrompida ou invertida sem pulo, porque guarda posição e velocidade.
- Valores iniciais, para ajustar no celular:

| Uso | Duração percebida | Passar do ponto |
|---|---|---|
| Liquid Glass (fluida) | 0,45 s | leve |
| Console retrô (rápida) | 0,28 s | com pulinho |
| Pontos (seca) | 0,22 s | quase nada |
| Modo zen (lenta) | 0,90 s | nenhum |

- A página real não muda de tamanho durante o movimento, porque isso trava celular fraco. A animação usa uma foto da página e troca pela real no fim.
- O app mede os quadros. Se cair abaixo da meta, reduz sozinho: primeiro o vidro, depois sombras, depois as animações secundárias.
- Os componentes da skill de vidro não são alterados. Em aparelho fraco, ou com animações Desligadas, o estilo inteiro troca para uma versão simples. Nunca se mistura vidro com substituto na mesma tela.

### Idiomas

- Um arquivo por idioma (pt-BR, en, es, fr, de, ru), com plurais pelas regras de cada idioma. O Rust devolve códigos de erro, nunca frases.
- Testes que falham se: faltar chave, faltar forma de plural do russo, sobrar variável ou aparecer texto fixo no código.
- Fontes, conferido no Google Fonts: Lexend e Doto **não têm letras russas**. Em russo: Onest no lugar da Lexend e Handjet, também de pontos, no lugar da Doto. Todas são livres (OFL) e vão dentro do app.
- O instalador do Windows (NSIS, do Tauri) já tem os seis idiomas de base.

### Visual

- **Identidade:** o rabo listrado, que nasceu do nome antigo, Quati, e combina com a cobra que o dono sugeriu para a logo. O logo é a Coral, uma cobra enrolada em Q, com os mesmos anéis. Os anéis viram os grupos de abas: cada anel, uma cor.
- **Liquid Glass:** componentes oficiais da skill, copiados sem alteração (licença MIT). Só nos controles, com um fundo de faixas largas para o vidro ter o que curvar. Sobre sites, barra simples.
- **Console retrô:** cores e fonte pedidas pelo dono. O verde #bef23c sobre #e6e4da tem contraste de só 1,03:1, então no tema claro ele é usado como preenchimento com texto escuro, nunca como texto. O ZyperOS é GPL-3.0: serve de inspiração, sem copiar código, ícone ou arte.
- **Pontos:** preto, branco, cinza e um vermelho. Títulos em Doto, linhas finas.
- **Estúdio:** grafite sem matiz, linhas finas, item escolhido com um fio de luz em cima, pontinhos no fundo e números em largura fixa. Claro e escuro. Só o clima vem do Photon Studio: sem copiar ícone, logo ou código. Não usa vidro, então serve também para aparelho fraco.
- A cor de destaque escolhida pelo dono substitui a cor padrão de cada estilo e é ajustada para manter contraste.
- Antes de mostrar qualquer tela: captura, crítica com design-critique, revisão com accessibility-review, correção e nova captura.

**O que a amostra do vidro ensinou (para a Fase 2):**

- Com a tela parada, o vidro não gasta nada: o desenho para sozinho.
- O kit deixa um contexto gráfico vivo mesmo com um site aberto. Ele não desenha, mas ocupa memória. Soltar exige mexer no kit, o que a regra proíbe.
- No tema claro, a chave desligada tem pouco contraste. A cor é do kit, então o fundo precisa compensar.
- Os botões de escolha dentro de um painel de vidro pegam a cor da página, e não do painel.
- O tempo até o vidro aparecer só pode ser medido no celular. Aqui não há placa de vídeo.

## O que o sistema não permite

| Pedido | Android | Windows |
|---|---|---|
| Ver RAM por aba | não; mostra o total do app e o número de abas vivas | aproximado: abas podem dividir um processo, e a tela avisa |
| Limitar RAM | não há trava real; o app suspende abas ao passar do limite | igual: pede economia e suspende abas |
| Limitar processador | não existe; o app só pausa abas paradas | sim, a testar na Fase 4 |
| Limitar internet | sim, por um intermediário local; vale para todas as abas juntas | sim, a testar por aba na Fase 4 |
| Suspender aba sem perder nada | parcial: volta endereço, histórico e rolagem; texto digitado pode se perder | sim, quando o sistema aceita |

Outros limites:

- O Google pode recusar login em navegadores feitos com WebView. Testar na Fase 0, no aparelho.
- Extensões do Chrome não funcionam no Android. Avisos (push) de sites também não.
- Sites da barra lateral param em segundo plano no Android, como em outros navegadores.
- Android 8 ou mais novo, com o componente WebView 111 ou mais novo (exigência do Tailwind 4). Se estiver velho, o app explica como atualizar.
- Instalador do Windows sem certificado pago mostra o aviso do SmartScreen.

## Importação

| Origem | Computador | Android |
|---|---|---|
| Chrome, Edge, Brave, Opera, Vivaldi | favoritos e histórico, lidos de uma cópia | arquivo HTML exportado no computador, ou Google Takeout. A ajuda do Chrome só descreve exportar pelo computador |
| Firefox | favoritos e histórico | arquivo HTML exportado |
| DuckDuckGo | arquivo HTML exportado | arquivo HTML exportado |

Senhas não são importadas. O app mostra quantos itens achou e pede confirmação antes de gravar.

## IA (Fase 5)

- A IA devolve só um texto estruturado com mudanças. O Rust confere contra uma lista fechada de configurações; o que não estiver nela é recusado. Depois: prévia, confirmação e Desfazer.
- A IA recebe só o pedido do dono e as configurações atuais. Texto, título e endereço de sites nunca entram.
- Programa do computador roda em pasta vazia, sem ferramentas e com tempo limite.

| Serviço | Chave de API | Conta |
|---|---|---|
| Claude | sim | A Anthropic não permite login do Claude em apps de terceiros nem passar pedidos pelo plano do usuário. Usar o programa instalado é zona cinzenta: só entra se as regras permitirem com clareza na Fase 5 |
| ChatGPT | sim | Programa Codex no computador. Login oficial "Sign in with ChatGPT" para apps de código aberto, planos Plus e Pro: no computador; no Android, a confirmar |
| Grok | sim | Programa Grok Build no computador |
| OpenCode | sim | Programa OpenCode no computador |

Chaves: Cofre de Credenciais no Windows, Secret Service no Linux, Android Keystore no celular.

## Fase 1 em detalhe

O contrato entre as partes, com pastas, comandos, eventos e o que falta para estar pronto, está no [FASE-1.md](FASE-1.md).

**Identificador conferido em 25/12/2026:**

- Compilado de verdade com o nome antigo, `io.github.nickguigui.quati`: o Tauri aceitou, o pacote saiu com esse nome e a assinatura vale. Falta instalar em um aparelho e testar o instalador do Windows com ele.
- Livre no Google Play e no F-Droid, comparado com um app que existe. O Google só garante a reserva no cadastro.

**Nome novo, conferido em 26/12/2026:**

- `io.github.nickguigui.qoto` está livre no Google Play e no F-Droid, comparado com um app que existe. Troca só o final do anterior, que o Tauri e o Android já aceitaram. Falta compilar com ele.
- Uma busca simples não achou navegador nem app chamado Qoto. Existe a qoto.org, um servidor do Mastodon, que é rede social, e pedidos de marca "QOTO" nos Estados Unidos para válvulas de água. Não foi feita pesquisa de marca registrada no Brasil.
- Em português, o som lembra "coto". Contado ao dono.

### Limites conhecidos da Fase 1

O que já se sabe que não funciona, ou funciona pela metade. Nada aqui é surpresa para as provas.

**Os dois**

- Tema escuro e versão simples ainda não estão no menu, como o dono pediu na amostra. O app segue o tema do aparelho. Os dois entram na Fase 2, com os estilos.
- Se o banco recusar gravar as abas, o app tenta de novo na próxima mudança, mas não avisa. Se fechar antes, a última mudança se perde.

**Android**

- Quem toca na barra e em Voltar antes de o teclado aparecer fecha só o teclado. O segundo Voltar fecha a barra.
- Um site pode baixar arquivos sem toque e sem pergunta, até 10 por minuto. O app avisa, mas o arquivo já fica em Downloads. Perguntar antes fica para depois.
- Um download para se o sistema fechar o app. APK baixado não instala direto: a pessoa abre pelo gerenciador de arquivos.
- Baixar de novo usa um segundo pedido ao site. Se o arquivo só existia como resposta de um formulário, vem outra coisa ou um erro.
- Um arquivo que o próprio site monta (`blob:`) não baixa quando a regra de segurança do site proíbe. O app avisa.
- Aba que dorme volta com o endereço, o histórico e a rolagem, mas o texto digitado pode se perder.
- Limpar a memória de uma aba que dormiu podia dar um engasgo na aba da frente. No emulador não deu: a maior pausa foi de 72 ms, igual à de sempre ali. Falta sentir no celular.
- Fechar uma aba pesada pode deixar memória presa até o motor resolver limpar.
- O WebView manda o nome do app a todo site (`X-Requested-With`), e não há jeito oficial de desligar.
- A aba anônima sai em branco na lista de apps recentes. Mas, ao abrir a lista direto da página, o Android mostra a própria tela ainda ao vivo, até a pessoa sair do app.
- Se o sistema matar o app com uma aba anônima aberta, os dados dela só somem na próxima abertura.

**Arquivos HTML**

- Podem carregar imagens, fontes e códigos da internet, como em qualquer navegador. Não abrem site sozinhos: isso pede um toque.
- Uma página que se declara `no-referrer` por script, ou que roda dentro de um quadro `sandbox`, não carrega os outros arquivos da pasta. *Service worker* não funciona.
- O mesmo arquivo aberto duas vezes vira duas cópias, e a lista de recentes não tem limite.

**Windows**

- O mesmo vale para as baixas sem toque, com o limite de 10 por minuto em cada aba. Um programa baixado assim fica marcado como vindo da internet.
- O filtro de sites perigosos da Microsoft (SmartScreen) fica desligado, porque ligado manda à Microsoft os endereços visitados. O dono ainda decide.
- Fechar o app no meio de um download deixa o arquivo pela metade em Downloads, com o nome certo, como se estivesse bom. Apagar essa sobra ao abrir de novo fica para a Fase 2.
- Uma página que manda baixar e se fecha no mesmo instante não baixa nada.
- O motor não pergunta mais "Manter ou excluir" ao baixar um programa: essa pergunta não aparecia no app, e o download ficava parado para sempre. O arquivo continua marcado como vindo da internet, e o app não o abre direto.
- Um site não consegue conversar com a janela que ele mesmo abriu (`window.opener`). Alguns logins em janela separada dependem disso.
- Limpar dados não limpa uma aba anônima que esteja aberta. Senha pedida pelo servidor usa a janela do próprio motor.
- Os atalhos de teclado só valem com o foco na interface. Em tela cheia, ninguém mostra o nome do site.

**Provas acertadas no fim da fase, para não reprovar o que está certo:** com downloads desligados, o arquivo cancelado tem até 6 s para sumir; no Android, a barra tem até 10 s para aceitar o cursor no emulador, que não tem placa de vídeo (a pior medida foi 8,2 s até ficar pronta); nos apps recentes, só conta a miniatura guardada; o Voltar que fecha o teclado e a barra juntos só é cobrado depois de o teclado aparecer, três vezes seguidas, e o apressado vira o limite escrito acima.

**Fora das provas automáticas:** o próprio arquivo do celular, porque as provas usam uma versão para emulador feita do mesmo código, Android 9, vídeo grande, uso sem rede no Windows, e tudo o que só o celular do dono mostra: fluidez, TalkBack, câmera, gestos e login do Google.

## Fase 0 em detalhe

Entrega: um app mínimo e feio, em APK e instalador do Windows, e um relatório.

| Prova | Passa se |
|---|---|
| Site em WebView separado | dois WebViews ao mesmo tempo, com a interface viva |
| Isolamento | a página hostil não chama nenhum comando |
| Barra em cima, embaixo e dividida | o contador da página de teste não zera |
| Menu animado sobre a página | aparece por cima, e o toque vai para o lugar certo |
| Três abas | trocar de aba mantém o texto digitado |
| Teclado, rotação, câmera, gestos | nada coberto, página não recarrega |
| Memória com 1 e 5 abas | medida e anotada |
| Fluidez no celular do dono | quadros medidos com vídeo e rolagem, comparando a camada em tela cheia com uma interface só do tamanho das barras |
| Envio de arquivo e vídeo em tela cheia | funcionam no WebView próprio do Android |
| Login do Google | a página de login aceita o navegador. O dono para antes da senha, porque a chave do app é pública |
| Leitor de tela | testado pelo dono no aparelho |

Se falhar no Android, paro e explico as opções: interface nativa em Kotlin com o mesmo núcleo em Rust, ou motor próprio (GeckoView), com APK bem maior.

### Relatório da Fase 0

Todas as provas obrigatórias passaram na rodada 51729234053 do GitHub, código `3701ba3`, em emuladores e no Windows do próprio GitHub. As medidas de memória do Android 16 e do Windows são da rodada anterior.

**Baixar:** [APK](https://github.com/nickguigui/quati/releases/download/fase-0/quati-prova.apk) e [instalador do Windows](https://github.com/nickguigui/quati/releases/download/fase-0/quati-prova-windows.exe). Os dois foram baixados pelo link público e são iguais aos compilados. O APK está assinado com a chave descartável.

| Prova | Android 16, motor 133 | Android 14, motor 113 | Windows, motor 158 |
|---|---|---|---|
| Site e interface ao mesmo tempo | passou | passou | passou |
| Site não manda no app: página local e página da rede | passou, 0 comandos aceitos em 20 tentativas | passou, 0 em 20 | passou, 0 em 20 |
| Barra em cima, embaixo e dividida, sem recarregar | passou | passou | passou |
| Toque vai para o lugar certo, com menu sobre a página | passou | passou | passou |
| Três abas guardam o texto; endereço certo; aba nova só com toque | passou | passou | passou |
| Limpar dados | passou | passou | passou |
| Teclado e tela deitada | passou | passou | não se aplica |
| Vídeo em tela cheia, com aviso e botão Voltar | passou | passou; o texto do aviso só foi lido no Android 16 | não testado; o WebView2 faz sozinho |
| Leitor de tela enxerga interface e site | passou | passou | não testado |
| Envio de arquivo abre o seletor | passou | passou | não testado |
| Página que quebra | o app nem fecha | o app fecha, reabre sozinho e avisa, mas perde as abas | só a página fecha |
| Memória, 1 aba e 5 abas | 206 MB e 222 MB | 169 MB e 158 MB | 214 MB e 333 MB |

**Conclusão:** a base funciona. Dá para ter sites separados da interface no Android e no Windows, sem trocar de motor.

**Escolhas técnicas que saem daqui:**

- **Menu sobre a página no Windows:** usar a foto. O menu fica limpo, com sombra e cantos redondos, e a página congela enquanto ele está aberto. Na camada transparente, os cantos ficaram quadrados e o texto do site vazou por trás.
- **Interface no Android:** camada em tela cheia. No emulador ela deu quase o mesmo que a recortada. O celular do dono decide.

**O que não deu para testar aqui:**

- Fluidez. O emulador não tem placa de vídeo e fez cerca de 20 quadros por segundo em todas as opções. Só vale no celular.
- Login do Google, TalkBack falando, câmera, gestos e recorte da tela: só no celular.
- A chegada do arquivo escolhido até o site, links para outros programas e a recriação da tela pelo Android.

**Testes no celular do dono**

| | O que fazer | O que deve aparecer |
|---|---|---|
| Obrigatório | Tocar em "1. Rodar provas" e esperar sem tocar | "Tudo certo" no alto da lista |
| Obrigatório | "2. Abrir página de teste", Menu, "Barra em cima" e depois "Barra embaixo" | a barra muda de lugar e o contador não volta a zero |
| Obrigatório | Abrir o Menu em cima da página e tocar fora dele | o menu fecha e a página não recebe o toque |
| Obrigatório | Digitar no campo de texto e girar o celular | o teclado não cobre o campo e o texto continua lá |
| Obrigatório | "3. Página do Google", só o e-mail, e Avançar | o app diz que o Google aceitou e fecha antes da senha |
| Obrigatório | "4. Copiar relatório" e colar na conversa | o texto do relatório |
| Opcional | "Vídeo em tela cheia" e depois Voltar | aviso com o nome do site; Voltar sai do vídeo |
| Opcional | "Enviar uma foto" | a galeria abre |
| Opcional | "Quebrar uma página" | o app avisa e continua funcionando |
| Opcional | Ligar o TalkBack e passar o dedo na página | ele lê os botões e o texto da página |

## Entrega e testes

- GitHub Actions gera APK e instalador a cada envio, e o `liberar.yml` publica em Releases, com link direto para o celular. O link só muda quando o `liberado.json` recebe a rodada que passou inteira e o código que o Supervisor aprovou.
- Todos os APKs precisam da mesma assinatura, senão o Android recusa atualizar. Na Fase 0, chave descartável em um app separado. Antes da Fase 1, o dono cola a chave definitiva nos segredos do GitHub; ela nunca entra no código, porque quem a tiver pode assinar uma atualização falsa.
- Emulador Android no GitHub Actions para os testes de fluxo. Capturas automáticas da interface nas combinações: em pé, deitado, com teclado × quatro estilos × três níveis de animação × alemão e russo.
- Quadros por segundo, vibração, toque e login real só valem no aparelho do dono.
- **Regra do Android no Brasil:** desde 30/09/2026 há exigência de desenvolvedor verificado, mas só nas lojas participantes. Instalar o APK direto continua igual. A regra geral chega em 2027; para isso existe uma conta gratuita de distribuição limitada, para até 50 aparelhos.

### Relatório da Fase 1

As 136 provas passaram na rodada 52033078039 do GitHub, código `44a5a71`, em emuladores e no Windows do próprio GitHub. O Supervisor aprovou esse mesmo código antes de o link ser trocado.

**Baixar:** [APK](https://github.com/nickguigui/quati/releases/download/fase-1/qoto-teste.apk) e [programa do Windows](https://github.com/nickguigui/quati/releases/download/fase-1/qoto-teste-windows.exe), compilação 13. Os dois foram baixados pelo link público e são iguais aos que saíram da rodada. O APK se chama "Qoto Teste", tem a assinatura de teste e serve para celular com Android 8 ou mais novo.

| Parte | Provas que passaram |
|---|---|
| Android 16, uso | 35 de 35 |
| Android 16, segurança | 27 de 27 |
| Windows | 66 de 66 |
| Android 14, só o aviso de motor antigo | 5 de 5 |
| O arquivo do celular: nome, versão e assinatura | 3 de 3 |

O que não funciona está em "Limites conhecidos da Fase 1", e o que só o celular mostra, logo depois deles.

**Testes no celular do dono**

| | O que fazer | O que deve aparecer |
|---|---|---|
| Obrigatório | Instalar, abrir e passar pelas três telas do começo | a tela inicial, com a cobra no nome Qoto |
| Obrigatório | Tocar na barra logo ao abrir, digitar `wikipedia.org` e ir | o texto não some, e o site abre |
| Obrigatório | Tocar nos três pontinhos, e tocar de novo | eles viram a cobra, e voltam a ser pontinhos |
| Obrigatório | Abrir três abas, fechar o app pelos recentes e abrir de novo | as três abas continuam lá |
| Obrigatório | Dentro de um site, apertar Voltar várias vezes | volta as páginas, depois a tela inicial, e só então sai |
| Obrigatório | Rolar um site comprido e abrir e fechar o menu algumas vezes | tudo liso, sem travar |
| Opcional | Baixar uma foto ou um PDF e abrir por Downloads | o arquivo abre |
| Opcional | Abrir um arquivo .html do celular em "Abrir HTML" | a página aparece |
| Opcional | Nova aba anônima, e depois a lista de apps recentes | a miniatura do app fica em branco |
| Opcional | Entrar na página de login do Google só com o e-mail, sem a senha | a página aceita e pede a senha; parar ali |

## Equipe

Vale a partir da Fase 1. Na Fase 0, a sessão principal fez a maior parte. No fim, a pedido do dono, entraram Back-end Windows, Back-end Android e Design.

| Papel | O que faz | Arquivos |
|---|---|---|
| CEO | sessão principal: decisões e integração | `PROGRESSO.md` |
| Front-end | interface e animações | `interface/`, menos as pastas de Design e Som |
| Back-end | Rust, Android e Windows | `nucleo/`, `app/`, `paginas/` |
| Design | estilos, telas e acessibilidade | `interface/estilos/`, `idiomas/` |
| GitHub | repositório, compilação, versões e links para baixar | `.github/` |
| Som | efeitos sonoros e som ambiente | `interface/sons/` |
| Testador | relata defeitos, não corrige | pastas de teste |
| Supervisor | só leitura; aprova ou devolve | nenhum |
| RH | no fim de cada fase, avalia cada agente pelo que entregou | nenhum; passa a avaliação ao CEO, que registra |

- Só é chamado quem tiver trabalho na fase, para não gastar o limite do dono.
- Um arquivo tem um dono por vez. Troca de dono só depois de gravar no Git.
- Agente parado ou entregando mal é encerrado pelo RH, e outro entra com instruções melhores. O motivo vai para a tabela abaixo.
- A divisão das pastas é proposta do CEO; o dono definiu os papéis.

| Fase | Agente | Avaliação do RH | Decisão e motivo |
|---|---|---|---|
| 1 | Front-end | Entregou as telas da fase. Defeito grave: abas guardadas e não abertas sumiam quando o Android refazia a tela. O contrato do CEO induziu ao erro; faltou testar. | Fica com instrução nova: testar a tela refeita com abas nunca abertas antes de entregar. O defeito foi sério, mas já tem conserto e prova. |
| 1 | Back-end núcleo | Fez a parte que guarda abas e histórico, abre os .zip e separa endereço de pesquisa, com 66 testes. Nenhum defeito das provas ligado a ele. | Fica. Entregou a parte dele, e nada pede mudança. |
| 1 | Back-end Android | Na primeira rodada, uma página de fora lia o arquivo local; depois, aba adormecida não devolvia memória. Corrigidos. Na rodada 9, as 61 provas do Android 16 passaram. | Fica. As provas acharam esses defeitos antes da primeira publicação, e eles não voltaram. |
| 1 | Back-end Windows | Entregou sem ter rodado em Windows, só compilado. As provas acharam nove defeitos. Depois provou a causa do download preso: 49 falhas em 49 antes, nenhuma em 96 depois. | Fica com instrução nova: rodar no Wine, que imita o Windows, antes de entregar. Começou fraco e terminou bem: 65 de 65 no Windows de verdade. |
| 1 | Design | Fez a marca, três logos e as amostras 3 a 5. A 4 foi ao dono com dois defeitos. O vidro está fora da meta de fluidez. | Fica com instrução nova: abrir a amostra do zero e tocar logo no começo antes de mandar. Achou e corrigiu os próprios erros. |
| 1 | Testador | Achou defeitos sérios nos dois sistemas. Mas a prova da tela refeita passou sem testar abas nunca abertas, e a do download preso passou na rodada 8 por sorte. | Fica com instrução nova: repetir o que depende de tempo e testar o que o nome da prova promete. Suas provas barraram as rodadas 8 e 9. |
| 1 | Supervisor | Achou as abas que sumiam, defeito que 126 provas não viram, e deixou um teste que mostra o erro. A versão saiu porque a publicação não esperava por ele. | Fica. Achou o pior defeito da fase. O que mudou foi a publicação, que agora espera o sim dele. |
| 1 | GitHub | Compila, prova e publica, e segurou as rodadas 8 e 9. Falha: publicava assim que as provas passavam, sem esperar o Supervisor. Foi assim que o defeito saiu. | Fica com instrução nova: só publicar depois do sim do Supervisor. O trabalho foi feito pelo CEO, e a trava já entrou. |
| 1 | Som | Não trabalhou nesta fase. Não há o que avaliar. | Fica. Entra na Fase 2, com os efeitos sonoros. |
| 1 | CEO | Consertou as abas e avisou o dono. Mas o contrato dele induziu ao erro, a versão saiu antes da revisão, e o Registro não contava nada disso. | Fica com instrução nova: não publicar enquanto o Supervisor revisa, e anotar no Registro toda falha que chegou ao dono. |

**Instruções novas do RH, a partir da Fase 2:**

1. Nenhuma versão vai para o link antes do sim do Supervisor, com trava no próprio GitHub. Defeito que chegar ao dono entra no Registro no mesmo dia.
2. Prova que depende de tempo roda várias vezes, e toda prova testa de fato o que o nome dela promete.
3. Quem faz usa o próprio trabalho antes de entregar: Windows no Wine, amostra com toque logo ao abrir, e tela refeita com abas nunca abertas.

## Requisitos completos

**Skills carregadas em 25/12/2026:** liquid-glass-sites, frontend-design, backend-design, design-critique, design-system, accessibility-review e ux-copy. A skill liquid-glass, da Apple, não é usada.

**Navegador:** barra de endereço (endereço abre, texto pesquisa), voltar, avançar, recarregar, abas, favoritos, histórico, downloads, aba anônima. Pesquisa por DuckDuckGo ou Google, à escolha. Grupos de abas com nome e cor, que recolhem.

**O que o WebView próprio do Android precisa refazer (Fase 1):** envio de arquivos, downloads, vídeo em tela cheia, permissões de câmera, microfone e local, janelas novas, janelas de aviso dos sites, erro de certificado, links para outros apps, queda do processo da página, botão voltar.

**Tela Funções:** tudo em um lugar, com busca, três pacotes prontos e botão de voltar ao padrão. Vale na hora, sem reiniciar e sem apagar dados.

**Animações:** tudo que aparece, some, muda de lugar ou é tocado se move com mola e leve passar do ponto. Segue o dedo, pode ser interrompida ou invertida no meio. As coisas nascem de onde foram tocadas: a aba cresce até virar página, o menu sai do botão. O toque responde na hora e nunca espera. 60 quadros por segundo ou mais. Completas (padrão), Reduzidas ou Desligadas, respeitando o sistema. Vibração leve, desligável. Não alterar o movimento interno da skill de vidro.

**Idiomas:** pt-BR, en, es, fr, de, ru. Segue o sistema; fora da lista, inglês. Troca na primeira abertura e nas configurações, na hora. Cada idioma com o próprio nome. Traduz menus, avisos, erros, zen, instalador e leitor de tela. Traduções naturais; datas, números e plurais corretos; telas cabem textos longos. Não traduz os sites.

**Player de HTML:** abre .html pelo seletor e pelo "Abrir com"; abre .zip com HTML, CSS, JS e imagens, bloqueando arquivos que saiam da pasta e limitando o tamanho. Recentes, com opção de remover. Modo Navegador (padrão) ou Player de HTML.

**Organização:** parecida com Chrome ou com DuckDuckGo. Barra em cima, embaixo ou dividida (padrão: endereço em cima, botões embaixo). Muda sem recarregar. Some ao rolar para baixo, volta ao rolar para cima, sobe com o teclado. Nada cobre página, câmera ou gestos.

**Estilos:** Liquid Glass (padrão); Console retrô (fundo #e6e4da claro e #111310 escuro, destaque #bef23c, Lexend, ícones em pixel art, sem vidro e sem degradê; início com favoritos, abas e HTMLs em destaque, carrossel Cover Flow ou grade); Pontos (preto, branco, cinza, toque de vermelho, Doto, linhas finas, espaço); Estúdio (acréscimo de 25/12/2026: grafite, linhas finas, inspirado no Photon Studio). Todos funcionam com qualquer organização. Nome, logo, ícones e mascote próprios. Não pode ter cara de feito por IA.

**Efeitos sonoros (Fase 2):** sons curtos que combinam com as animações: abrir e fechar aba, menus, botões, chaves e troca de tema.

- Totalmente desligados em todos os pacotes, inclusive no Completo. O dono liga nas configurações.
- Botão geral, um botão por tipo de som, volume próprio e botão para ouvir antes.
- O agente de Som cria sons originais, com um conjunto para cada estilo visual.
- O dono pode trocar qualquer som por um MP3 dele, com limite de tamanho e duração, e voltar ao original.
- O som nunca atrasa a animação e respeita o modo silencioso do celular.

**Som ambiente (Fase 4, inspirado no Opera GX):**

- Desligado de início. Volume próprio, repetição, entrada e saída suaves.
- Fontes: sons do app, um MP3 do dono ou um link do YouTube, TikTok ou outro site.
- Link: por padrão, toca em um miniplayer com o player oficial do site, sem baixar.
- No computador, opção avançada com o yt-dlp instalado pelo usuário, para baixar só o áudio de conteúdo próprio, livre ou com permissão. A tela mostra esse aviso.
- O yt-dlp não vem dentro do app. O link é validado e nunca vira comando do sistema.
- No Android, dizer ao dono na Fase 4 o que é possível.
- Baixa o volume ou pausa sozinho quando outro vídeo ou música começar.

**Temas:** cor de destaque; seguir o sistema (padrão), claro, escuro ou automático com horário ajustável.

**Modo zen:** barra lateral com sites e apps web do dono; respiração, meditação, alongamento, timer de foco; sons livres de direitos com volume próprio; lembretes desligados até o dono ativar. Sem prometer efeitos na saúde.

**Desempenho:** painel de RAM, processador e internet; limitadores; abas mais pesadas; suspender abas paradas. Onde não houver limite real, a tela diz. Nenhum botão falso.

**IA:** pedidos em qualquer idioma do app, inclusive ligar e desligar funções. Só configurações permitidas, sem rodar código. Prévia, confirmação, Desfazer. Chaves só no cofre do sistema. Nunca pedir senha nem copiar cookies. O navegador funciona inteiro sem IA.

**Primeira abertura:** telas curtas e puláveis: idioma, estilo, organização e barra, tema, pesquisa, importação, funções. O pacote Simples já vem marcado, e a tela de funções mostra Completo e Zen com o mesmo destaque, cada um com uma prévia do que liga. Tudo muda depois.

**Testes:** em Rust para endereço, pesquisa, .zip, importação e configurações; traduções; cada função ligada e desligada; telas em todas as combinações. Só está pronto se compilação e testes passarem.

**Relatório de cada entrega:** o que foi testado, o que falta testar em aparelho real, o que não deu para fazer e onde baixar.

**Linux:** compila e roda os testes desde a Fase 1; instalador próprio na Fase 6, depois do Windows.

## Lista de pedidos por fase

| Seção do pedido | Fase |
|---|---|
| 2 Base técnica | 0 e 1 |
| 3 Liga e desliga, tela Funções, pacotes | 1; cada função nova entra já com seu botão |
| 4 Animações | base na 1, variações na 2, revisão na 6 |
| 5 Idiomas | sistema na 1; cada tela nova já sai nos seis |
| 6 Navegador | 1; grupos e importação na 3 |
| 7 Player de HTML | 1 |
| 8 Organização da tela | 2 |
| 9 Estilos | 2 |
| Efeitos sonoros (acréscimo) | 2 |
| Som ambiente (acréscimo) | 4 |
| Equipe nova e RH (acréscimo) | a partir da 1 |
| 10 Temas | 2 |
| 11 Modo zen | 4; barra lateral na 3 |
| 12 Desempenho | 4; suspensão simples na 1 |
| 13 IA | 5 |
| 14 Primeira abertura | idioma, pesquisa e pacotes (Simples marcado; Completo e Zen bem visíveis) na 1; cresce a cada fase |
| 16 Testes e entrega | desde a 0 |

## Registro

- 25/12/2026: plano escrito. O Supervisor reprovou a primeira versão com nove problemas; todos corrigidos aqui.
- 25/12/2026: plano aprovado pelo dono e trazido para `nickguigui/quati`. Fase 0 começou.
- 25/12/2026: revisão do Supervisor na Fase 0. Nenhum caminho para um site mandar no app. Apontou provas que podiam passar sem provar nada, tela cheia sem aviso, endereço errado e abas sem clique no Windows, e guia da chave sem versão fixa.
- 25/12/2026: as provas novas acharam três defeitos: no Android 14 o app fechava inteiro quando o motor de páginas quebrava, no Android fechar uma aba em tela cheia deixava o vídeo preso na tela, e no Windows limpar dados deixava cookies. A primeira versão da amostra do Liquid Glass foi enviada ao dono, que gostou e pediu quatro mudanças: tirar os itens de exemplo, Voltar sem fechar, versão simples no menu e mais leveza.
- 25/12/2026: Fase 0 entregue. Android 14, Android 16 e Windows passaram, e os links foram conferidos. Fase 1 começou, com a equipe nova.
- 25/12/2026: acréscimo do dono: equipe nova com RH, a partir da Fase 1, efeitos sonoros na Fase 2 e som ambiente na Fase 4.
- 26/12/2026: o dono trocou o nome de Quati para Qoto. Mudaram os textos nos seis idiomas, o letreiro, os arquivos do instalador e os nomes no código. Os links da Fase 0 continuam com o nome antigo, porque os arquivos já estavam publicados.
- 26/12/2026: as provas da Fase 1 acharam defeitos de verdade, todos corrigidos: no Android, a barra apagava o endereço se o teclado sumisse, a aba que dormia não devolvia memória nem voltava ao mesmo ponto, e o relógio sumia na aba anônima clara; no Windows, a janela nascia maior que a tela, o download de programa ficava parado, a localização era pedida duas vezes e o motor visitava um site que o app tinha barrado.
- 26/12/2026: a rodada 7 passou em todas as provas e publicou sozinha uma versão com um defeito grave, que o Supervisor achou logo depois: quando o Android refazia a tela, as abas guardadas que ainda não tinham sido abertas sumiam. A causa começava em uma linha errada do `FASE-1.md`. O dono foi avisado de que aquela não era a versão para testar. Consertado e provado na rodada 9.
- 26/12/2026: a amostra 4 do vidro foi ao dono com dois defeitos: um contorno sozinho no botão Menu e, às vezes, um toque perdido logo ao abrir. Corrigidos na amostra 5, que também traz o estilo Estúdio como opção extra.
- 26/12/2026: na segunda revisão, o Supervisor devolveu de novo. No Android, um site podia abrir uma janela para o endereço de outro e escrever nela antes de ele responder, e a barra ficava com o domínio do outro. O defeito vinha desde 25/12, e nem as provas nem a primeira revisão o viram. Corrigido no app e na interface, com prova nova. A rodada 10 foi parada antes de publicar.
- 27/12/2026: o dono escolheu a logo Coral.
- 27/12/2026: a rodada 11 reprovou uma prova de 136. O Voltar chegou antes de o teclado ser desenhado, no emulador atrasado, e a barra ficou aberta. Virou limite conhecido, com prova dos dois casos. Como as provas teriam de rodar de novo, a logo entrou na rodada 12.
- 27/12/2026: a rodada 12 reprovou duas provas de 136, por motivos diferentes.
  - No Windows, era defeito do app: uma pergunta feita pelo site logo depois de outra abria por baixo dele, e o toque em "Cancelar" caía no site. Consertado, com teste, e a prova agora faz cinco seguidas.
  - No Android, era erro da prova nova: ela anotou a aba da frente antes de o motor dizer qual era. O registro do aparelho mostra que o app não saiu da página. O segundo Voltar fechou a barra nas três vezes apressadas.
- 27/12/2026: a rodada 13 passou nas 136 provas, com o sim do Supervisor, e saiu no link. Fase 1 entregue.
- 27/12/2026: a pedido do dono, a Fase 2 começou enquanto a rodada 13 terminava, em uma cópia separada. Entrou o tema: menu, Ajustes e por horário.
- 27/12/2026: entraram os quatro estilos, as barras e organizações, a cor de destaque, os sons, a primeira abertura em cinco telas, os Ajustes na ordem nova e o Liquid Glass na tela inicial, no menu e em Ajustes. Tudo conferido no simulador; falta o emulador, o Windows e o celular.
- 27/12/2026: o Testador achou que trocar a posição da barra depressa deixava botões de vidro sem fundo. O kit lia só o primeiro de dois avisos do navegador. Consertado sem mexer no kit, e a peça sem desenho agora mostra um fundo liso.
- 27/12/2026: o Supervisor achou que um site conseguiria prender a barra escondida no Android: um aviso de sumir cruzava com a altura da barra que voltava. Consertado, com a sequência em teste. Não chegou a nenhum APK.
- 27/12/2026: o Supervisor também achou que um MP3 com a etiqueta adulterada enganava a conta da duração e abria centenas de MB. Agora é recusado nos dois lados. Um quarto achado, código baixado à toa no computador, também saiu.
- 27/12/2026: os três achados do vidro foram consertados. O aviso de versão simples agora só aparece com a troca feita; se a placa de vídeo falha, o app tenta poucas vezes, desiste e conta; e o texto digitado não se perde na troca. No caminho, o Design achou e consertou outro: ir a um app e voltar apagava o que estava na barra.

## Fontes conferidas

- Tauri e wry: código-fonte, versões 2.13.1 e 0.58.2
- Android: https://developer.android.com/developer-verification/guides/faq
- Claude: https://code.claude.com/docs/en/legal-and-compliance
- ChatGPT: https://developers.openai.com/siwc/token-sharing-open-source
- Grok: https://docs.grok.com/build/cli/headless-scripting
- Vidro: https://github.com/bilalgursen/liquid-glass (MIT)
- ZyperOS: https://github.com/tarikbc/ZyperOS (GPL-3.0, só inspiração)
- Fontes: https://github.com/google/fonts
