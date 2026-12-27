// Diz ao app se a pessoa rola para baixo ou para cima. As regras são as de `Sentido.kt`, do Android.
//
// Roda ao lado da página, em um mundo separado: divide com ela só a tela. O site não vê nada daqui, não
// chama nada daqui, e um evento que ele inventa chega com `isTrusted` falso. Aqui também não se mexe na
// página: só se lê onde ela está.
(() => {
  if (globalThis.qoto) return;

  // Em pontos da tela, e em milésimos de segundo.
  const FOLGA = 16;
  const PAUSA = 250;
  const EMBALO = 4000;
  const ANIMACAO = 500;
  const DESCE = 1;
  const SOBE = -1;
  const TECLAS = {
    ArrowDown: DESCE,
    PageDown: DESCE,
    End: DESCE,
    " ": DESCE,
    ArrowUp: SOBE,
    PageUp: SOBE,
    Home: SOBE,
  };

  // ------------------------------------------------------------ o que a pessoa faz

  let gesto = 0;
  /** Depois desta hora, o que se mexer não foi a pessoa. */
  let ate = 0;
  /** Fim do embalo, se o dedo já soltou. */
  let fim = 0;
  let ponto = 0;

  const soltar = () => {
    gesto = 0;
    ate = 0;
    fim = 0;
  };
  const impulso = (para) => {
    gesto = para;
    ate = performance.now() + ANIMACAO;
    fim = 0;
  };
  const arrastar = (y) => {
    const andou = ponto - y;
    if (andou * gesto <= 0 && Math.abs(andou) <= FOLGA) return;
    gesto = Math.sign(andou);
    ponto = y;
    ate = performance.now() + PAUSA;
  };
  /** O embalo vale enquanto a página não parar. */
  const foiEla = (passo) => {
    const agora = performance.now();
    if (Math.sign(passo) * gesto <= 0 || agora > ate) return false;
    if (agora < fim) ate = Math.min(agora + PAUSA, fim);
    return true;
  };
  const escreve = (alvo) =>
    alvo?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(alvo?.tagName);

  // ------------------------------------------------------------- o que contar ao app

  let y = scrollY;
  let andado = 0;
  let barras = 0;
  let dito = null;
  let entregue = null;
  let espera = null;

  const entregar = () => {
    if (!espera || !dito || dito === entregue) return;
    entregue = dito;
    espera(dito);
    espera = null;
  };
  const dizer = (novo) => {
    dito = novo;
    entregar();
  };
  const recomecar = () => {
    andado = 0;
    y = scrollY;
  };

  const rolou = () => {
    const passo = scrollY - y;
    y = scrollY;
    // Chegar ao topo só traz a barra de volta: vale para qualquer um, até para um script.
    if (y <= 0) {
      andado = 0;
      return dizer("topo");
    }
    if (!passo || !foiEla(passo)) return;
    if (Math.sign(passo) !== Math.sign(andado)) andado = 0;
    andado += passo;
    const novo = andado > 0 ? "baixo" : "cima";
    if (Math.abs(andado) < FOLGA || novo === dito) return;
    const resto = document.scrollingElement.scrollHeight - innerHeight - y;
    // Sem as barras, a página cresce. No fim dela, o motor puxaria o texto; no topo, nada sobraria para
    // subir e trazer a barra de volta.
    if (andado > 0 ? y >= FOLGA && resto >= barras : resto > 0) dizer(novo);
  };

  const parada = new AbortController();
  const ouvir = (tipo, fazer) =>
    addEventListener(tipo, (e) => e.isTrusted && fazer(e), {
      capture: true,
      passive: true,
      signal: parada.signal,
    });

  // Com Ctrl, a roda muda o tamanho da página.
  ouvir("wheel", (e) => !e.ctrlKey && e.deltaY && impulso(Math.sign(e.deltaY)));
  ouvir("keydown", (e) => {
    const para = TECLAS[e.key];
    if (!para || e.altKey || e.metaKey || escreve(e.composedPath()[0])) return;
    impulso(e.key === " " && e.shiftKey ? SOBE : para);
  });
  ouvir("touchstart", (e) => {
    soltar();
    ponto = e.touches[0].screenY;
  });
  // Dois dedos ampliam a página. A medida é a da tela: a página pode mudar de lugar no meio do gesto.
  ouvir("touchmove", (e) => {
    if (e.touches.length === 1) return arrastar(e.touches[0].screenY);
    soltar();
    ponto = e.touches[0].screenY;
  });
  ouvir("touchend", (e) => {
    if (e.touches.length || !gesto) return soltar();
    ate = performance.now() + PAUSA;
    fim = performance.now() + EMBALO;
  });
  ouvir("touchcancel", soltar);
  // Uma lista dentro da página também rola, e não é a página.
  ouvir("scroll", (e) => e.target === document && rolou());
  // A barra sumiu ou voltou, e a página mudou de tamanho. Ninguém rolou.
  ouvir("resize", recomecar);

  globalThis.qoto = {
    /** Responde quando o sentido mudar. Um pedido novo solta o anterior, com nada. */
    proximo() {
      espera?.("");
      return new Promise((responder) => {
        espera = responder;
        entregar();
      });
    },
    /** Outra página, outra aba ou a barra de volta. `altura`: a das barras, em pontos do aparelho. */
    esquecer(altura) {
      barras = altura / devicePixelRatio;
      dito = null;
      entregue = null;
      recomecar();
    },
    parar() {
      parada.abort();
      espera?.("");
      delete globalThis.qoto;
    },
  };
})();
