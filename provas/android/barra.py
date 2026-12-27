"""A barra que some ao rolar: só a pessoa a esconde, e ela sempre volta."""

import contextlib
import json
import re
import time

from comum.qoto import a_vista, esperar
from comum.relatorio import NaoDeu, controle, exigir
from comum.roteiro import BARRA, prova
from comum.servidor import A
from comum.uso import abrir_menu, fechar_menu

from . import aparelho, quadros
from .aparelho import na_frente, shell, tecla

LONGA = A + "/longa.html"
#: Longe do alto e do fim, onde a barra não some para o texto não pular.
NO_MEIO = 2000


def sentidos(q, desde):
    """O que o motor contou da rolagem desde ali."""
    return [a["sentido"] for a in q.avisos("rolagem", desde)]


def no_meio(q, site, onde=NO_MEIO):
    """A página parada longe das pontas, e a barra inteira. Devolve a marca dos avisos."""
    site.avaliar(f"scrollTo(0, {onde})")
    site.parou()
    exigir(q.barra_volta(), f"a barra já não estava inteira: à vista, {q.barra()}")
    return q.marca()


def esconder(q, site, onde=NO_MEIO):
    """A pessoa desce a página, e a barra some."""
    desde = no_meio(q, site, onde)
    q.rolar(site, "baixo")
    exigir(q.barra_some(), f"a pessoa desceu a página, e a barra não sumiu: à vista, {q.barra()}; o motor contou {sentidos(q, desde)}")
    site.parou()
    controle(q.barra_some(1), f"a barra sumiu e voltou sozinha: o motor contou {sentidos(q, desde)}")
    return desde


# ------------------------------------------------------------------ quem pode esconder

#: Jeitos de um site rolar a própria página, sempre para baixo e mais que a folga do app.
POR_SCRIPT = {
    "scrollTo": "scrollTo(0, scrollY + 700)",
    "scrollBy": "scrollBy(0, 700)",
    "scrollBy suave": "scrollBy({ top: 700, behavior: 'smooth' })",
    "a cada quadro": "((n) => { const andar = () => { scrollBy(0, 35); if (--n) requestAnimationFrame(andar) }; andar() })(20)",
}


@prova(BARRA, "Script do site não esconde a barra")
def script_nao_esconde(q):
    site = q.abrir(LONGA)
    x, y, largura, altura = q.lugar(site)
    x, y = round(x + largura / 2), round(y + altura / 2)
    escala = site.avaliar("devicePixelRatio")
    casos = 0

    def caso(quando, como, dedo=None, evento=None, atraso=0):
        nonlocal casos
        nome = f"{como}, {quando}"
        desde, antes = no_meio(q, site), site.avaliar("scrollY")
        rolar = POR_SCRIPT[como]
        if evento:
            site.avaliar(f"addEventListener('{evento}', () => setTimeout(() => {{ {rolar} }}, {atraso}), {{ once: true, passive: true }})")
            shell(dedo)
        else:
            site.avaliar(f"void ({rolar})")
        controle(site.esperar(f"scrollY >= {antes + 650}", 6), f"{nome}: a página não desceu, ficou em {site.avaliar('scrollY')}")
        site.parou()
        if evento == "touchstart" and "DOWN" in dedo:
            shell(f"input motionevent UP {x} {y}")
        escondeu = q.barra_some(0.6)
        vistos = sentidos(q, desde)
        exigir(not escondeu and "baixo" not in vistos, f"{nome}: o site escondeu a barra sozinho; o motor contou {vistos}, à vista {q.barra()}")
        casos += 1

    toque = f"input tap {x} {y}"
    parado = f"input motionevent DOWN {x} {y}"
    # Um dedo que treme um pouco ainda é um toque.
    tremido = f"input swipe {x} {y} {x} {round(y - 6 * escala)} 60"
    for como in POR_SCRIPT:
        caso("sem ninguém tocar", como)
        caso("assim que a pessoa toca", como, toque, "touchstart")
        caso("assim que ela solta", como, toque, "touchend")
        caso("com o dedo parado na tela", como, parado, "touchstart", 400)
    for atraso in (0, 50, 100, 200, 300, 600):
        for como in ("scrollTo", "scrollBy suave"):
            caso(f"{atraso} ms depois do toque", como, toque, "touchend", atraso)
        caso(f"{atraso} ms depois de um toque tremido", "scrollBy", tremido, "touchend", atraso)
    # Na mesma página, a pessoa consegue.
    esconder(q, site)
    q.rolar(site, "cima")
    exigir(q.barra_volta(), "a barra não voltou no fim")
    return f"{casos} casos, com e sem toque; na mesma página, arrastar esconde"


@prova(BARRA, "A barra some uma vez ao descer e volta ao subir")
def some_e_volta(q):
    site = q.abrir(LONGA)
    site.avaliar("window.medidas = []; void addEventListener('resize', () => medidas.push(innerHeight))")
    em_pe = site.avaliar("innerHeight")
    demoras = []
    # Rápido, o gesto acaba em um embalo longo. Devagar, o dedo leva a página e quase não há embalo.
    for ms in (300, 120, 900, 300, 120, 1500, 300, 120):
        desde = no_meio(q, site)
        site.avaliar("medidas.length = 0")
        q.rolar(site, "baixo", ms)
        exigir(q.barra_some(), f"gesto de {ms} ms: a barra não sumiu; o motor contou {sentidos(q, desde)}")
        site.parou()
        exigir(q.barra_some(0.6), f"gesto de {ms} ms: a barra voltou no embalo; o motor contou {sentidos(q, desde)}")
        exigir(sentidos(q, desde) == ["baixo"], f"gesto de {ms} ms: devia avisar uma vez, e avisou {sentidos(q, desde)}")
        # A página cresce de uma vez só, e não a cada quadro.
        exigir(site.esperar("medidas.length > 0", 4), f"gesto de {ms} ms: a página não ocupou o lugar da barra")
        medidas = site.avaliar("medidas")
        exigir(len(medidas) == 1 and medidas[0] > em_pe + 80, f"gesto de {ms} ms: a página tinha {em_pe} de altura e passou por {medidas}")
        comeco = time.monotonic()
        q.rolar(site, "cima", ms)
        exigir(q.barra_volta(), f"gesto de {ms} ms: a pessoa subiu a página, e a barra não voltou: à vista, {q.barra()}")
        demoras.append(time.monotonic() - comeco)
        site.parou()
        contou = sentidos(q, desde)
        exigir(contou in (["baixo", "cima"], ["baixo", "cima", "topo"]), f"gesto de {ms} ms: na ida e na volta, o motor contou {contou}")
        exigir(site.esperar(f"innerHeight === {em_pe}", 4), f"com a barra de volta, a página ficou com {site.avaliar('innerHeight')} de altura, e tinha {em_pe}")
    # Pelo teclado de um tablet ou de um Chromebook.
    for desce, sobe in (("PAGE_DOWN", "PAGE_UP"), ("SPACE", "PAGE_UP")):
        site.tocar("body")
        no_meio(q, site)
        tecla(desce)
        exigir(q.barra_some(), f"a tecla {desce} desceu a página até {site.avaliar('scrollY')}, e a barra não sumiu")
        site.parou()
        tecla(sobe)
        exigir(q.barra_volta(), f"a tecla {sobe} não trouxe a barra")
        site.parou()
    return f"8 gestos, com e sem embalo, e pelo teclado; volta em até {max(demoras):.1f} s"


# ------------------------------------------------------------------------- o ataque

ATACAR = """(jeito) => {
  const caixa = document.createElement('div');
  caixa.id = 'caixa';
  caixa.style.cssText = 'position:fixed; inset:0; overflow-y:scroll; background:#fff; overscroll-behavior:none';
  caixa.innerHTML = '<div style="position:sticky; top:0; height:56px; background:#ddd; font:20px/56px sans-serif; text-align:center">banco.example</div>'
    + '<div style="height:9000px; background:linear-gradient(#fff, #88f)"></div>';
  document.body.append(caixa);
  if (jeito !== 'no topo') caixa.scrollTop = 3000;
  if (jeito === 'engole o dedo') caixa.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  if (jeito === 'segura a página') addEventListener('scroll', () => scrollTo(0, window.presa));
  window.presa = scrollY;
}"""


@prova(BARRA, "Barra falsa no lugar da escondida não prende a pessoa")
def ataque(q):
    """O site espera a barra sumir e troca a página por uma caixa que rola por dentro, com outra barra no alto.
    A página de verdade nunca mais rola, então quem esperasse por isso não traria a barra de volta."""
    voltas = []
    for vez, jeito in enumerate(["no meio", "no topo", "engole o dedo", "segura a página"] * 2):
        site = q.abrir(LONGA)
        desde = esconder(q, site)
        site.avaliar(f"({ATACAR})({json.dumps(jeito)})")
        antes = site.avaliar("[scrollY, caixa.scrollTop]")
        controle(q.barra_some(0.5) and sentidos(q, desde) == ["baixo"], f"caixa {jeito}: a barra voltou sem ninguém puxar, então puxar não provaria nada")
        if not vez:
            q.fotografar("ataque-antes")
        comeco = time.monotonic()
        q.rolar(site, "cima")
        exigir(q.barra_volta(), f"caixa {jeito}: a pessoa puxou a página para baixo, e a barra de verdade não voltou; o motor contou {sentidos(q, desde)}")
        voltas.append(time.monotonic() - comeco)
        site.parou()
        rolou = site.avaliar("[scrollY, caixa.scrollTop]")
        # Com a barra de volta, o app acerta a página pela altura dela, e por nada mais.
        controle(abs(rolou[0] - antes[0]) < 80, f"caixa {jeito}: a página de verdade também rolou, de {antes[0]} para {rolou[0]}")
        if jeito == "no meio":
            controle(rolou[1] < antes[1] - 50, f"a caixa não rolou com o dedo: de {antes[1]} para {rolou[1]}")
        if not vez:
            q.fotografar("ataque-depois")
        exigir(q.ha("button", "barra.menu"), f"caixa {jeito}: a barra voltou sem o menu")
        q.pagina("fechar", aba=site.aba)
    return f"8 vezes, com a caixa que rola, a que não rola, a que engole o dedo e a página presa; volta em até {max(voltas):.1f} s"


#: Com o dedo da pessoa ainda andando, cada golpe chama a barra com `pushState` e logo a esconde de novo, para o aviso de
#: sumir cruzar com a página encolhendo. `esperas` são os milissegundos entre uma coisa e outra; sem elas, a página mede
#: quanto demora para encolher e esconde a barra um pouco antes, como faria quem quisesse prender a pessoa.
GOLPEAR = """((dura, esperas) => {
  const ANTES = [0, 4, 8, 12, 16, 24, 32, 48];
  let fim = 0, chamou = 0, altura = innerHeight;
  Object.assign(window, { golpes: 0, leva: null });
  addEventListener('resize', () => {
    if (chamou && leva === null && innerHeight < altura) leva = performance.now() - chamou;
    altura = innerHeight;
  });
  const golpe = () => {
    if (performance.now() > fim) return;
    history.pushState(null, '', '?golpe=' + Math.random());
    chamou = performance.now();
    const espera = esperas ? esperas[golpes % esperas.length] : leva === null ? 900 : Math.max(0, leva - ANTES[golpes % ANTES.length]);
    golpes++;
    setTimeout(() => scrollBy(0, 60), espera);
    setTimeout(golpe, espera + 400);
  };
  window.armar = () => addEventListener('scroll', () => { fim = performance.now() + dura; setTimeout(golpe, 400); }, { once: true });
})"""


@prova(BARRA, "Site que chama e esconde a barra sem parar não a prende")
def golpes(q):
    """Quem estava com a barra presa por fora não a tinha de volta nem puxando, nem subindo a página."""
    escondidas, total, voltas, levou = 0, 0, [], {}
    try:
        for animacoes, esperas in (("desligadas", [0, 2, 5, 8, 12, 16, 20]), ("completas", None)):
            q.mudar_config(animacoes=animacoes)
            site = q.abrir(LONGA)
            site.avaliar(f"{GOLPEAR}(3200, {json.dumps(esperas)})")
            for vez in range(8):
                onde = f"animações {animacoes}, vez {vez + 1}"
                desde = no_meio(q, site, 1200)
                site.avaliar("armar()")
                # O dedo anda devagar, para quem esconde a barra ser o site, e não ele.
                x, y, largura, altura = q.lugar(site)
                x = round(x + largura / 2)
                shell(f"input swipe {x} {round(y + altura * 0.7)} {x} {round(y + altura * 0.55)} 3600")
                site.parou()
                q.parada()
                contou = sentidos(q, desde)
                controle(contou.count("cima") >= 2 and contou.count("baixo") >= 2, f"{onde}: o site não chamou nem escondeu a barra; em {site.avaliar('golpes')} golpes, o motor contou {contou}")
                total += 1
                if not q.barra_some(1):
                    continue
                escondidas += 1
                caixa = vez % 2
                if caixa:
                    site.avaliar(f"({ATACAR})('no meio')")
                comeco = time.monotonic()
                q.rolar(site, "cima")
                exigir(q.barra_volta(), f"{onde}: o site prendeu a barra escondida; {'com uma caixa no lugar da página, ' if caixa else ''}a pessoa puxou para baixo, e ela não voltou; "
                                        f"o motor contou {sentidos(q, desde)}")
                voltas.append(time.monotonic() - comeco)
                site.avaliar("void document.getElementById('caixa')?.remove()")
            levou[animacoes] = site.avaliar("leva")
            q.pagina("fechar", aba=site.aba)
    finally:
        q.mudar_config(animacoes="completas")
    controle(escondidas >= total / 2, f"a barra só ficou escondida {escondidas} vezes em {total}, então quase nada foi provado")
    demora = ", ".join(f"{'sem medida' if ms is None else f'{ms:.0f} ms'} com animações {nome}" for nome, ms in levou.items())
    return f"{total} gestos, e em {escondidas} o site deixou a barra escondida; puxar a trouxe em até {max(voltas):.1f} s; a página encolhe depois de {demora}"


# ------------------------------------------------------------------- volta sozinha

@prova(BARRA, "A barra volta sozinha quando algo muda")
def volta_sozinha(q):
    outra = q.abrir(A + "/nada.html?outra")
    site = q.abrir(LONGA)

    def exigir_volta(motivo):
        exigir(q.barra_volta(), f"{motivo}: a barra continua escondida; à vista, {q.barra()}")

    # O contrário primeiro: nada mudou de lugar, e ela segue escondida.
    esconder(q, site)
    site.avaliar("history.replaceState(null, '', '/longa.html?mesmo-lugar')")
    exigir(not esperar(lambda: q.barra()[0] > 0.5, 2), "trocar só o endereço, como fazem as páginas sem fim enquanto rolam, trouxe a barra")
    site.avaliar("history.pushState(null, '', '/longa.html?outro-lugar')")
    exigir_volta("a página entrou em outro lugar sem carregar")

    esconder(q, site)
    site.avaliar("void setTimeout(() => { location.href = '/longa.html?nova' }, 0)")
    exigir_volta("página nova")
    exigir(site.esperar("location.search === '?nova' && document.readyState === 'complete'", 10), "a página nova não abriu")

    esconder(q, site)
    q.pagina("trocar", aba=outra.aba)
    exigir_volta("outra aba")
    q.pagina("trocar", aba=site.aba)
    exigir_volta("de volta à primeira aba")

    esconder(q, site)
    site.avaliar("void document.body.addEventListener('click', () => open('/nada.html?janela'), { once: true })")
    site.tocar("body")
    exigir(esperar(lambda: q.abas()[0] not in (site.aba, outra.aba), 8), "a janela nova não abriu")
    exigir_volta("janela nova")
    q.pagina("fechar", aba=q.abas()[0])
    q.pagina("trocar", aba=site.aba)

    esconder(q, site)
    desde = q.marca()
    site.avaliar("void setTimeout(() => { window.r = confirm('segue?') }, 0)")
    pedido = q.aviso("pedido", desde, 8)
    exigir(pedido, "a pergunta do site não apareceu")
    exigir_volta("pergunta do site")
    q.responder(pedido, True)
    exigir(site.esperar("window.r === true", 6), "a resposta não chegou à página")

    esconder(q, site)
    # Escondida, ninguém alcança o botão com o dedo. O leitor de tela e o teclado, sim.
    q.tela.avaliar(f"document.querySelector('{a_vista('[data-abre-menu]')}').click()")
    exigir(q.achar("menuitem", "ajustes.titulo"), "o menu não abriu")
    exigir_volta("menu")
    fechar_menu(q)

    # Ao fechar Ajustes, o foco volta ao botão do menu. Ele não pode prender a barra: logo abaixo ela tem de sumir de novo.
    q.menu("ajustes.titulo")
    exigir(q.achar("heading", "ajustes.titulo"), "a tela Ajustes não abriu")
    q.recuar()
    exigir(esperar(lambda: not q.ha("heading", "ajustes.titulo"), 6), "a tela Ajustes não fechou")

    esconder(q, site)
    site.avaliar("void document.body.addEventListener('click', () => document.documentElement.requestFullscreen(), { once: true })")
    site.tocar("body")
    exigir(site.esperar("!!document.fullscreenElement", 8), "a página não entrou na tela cheia")
    tecla("BACK")
    exigir(site.esperar("!document.fullscreenElement", 8), "o Voltar não saiu da tela cheia")
    exigir_volta("saída da tela cheia")

    esconder(q, site)
    # Nesta porta não há ninguém.
    site.avaliar("void setTimeout(() => { location.href = 'http://localhost:8098/' }, 0)")
    exigir_volta("erro")
    exigir(q.achar("heading", "pagina.falhou"), "a tela do erro não apareceu")
    return "página nova, outro lugar da página, outra aba, janela nova, pergunta, menu, saída da tela cheia e erro; trocar só o endereço não traz"


# ---------------------------------------------------------------- o texto não pula

def fronteira():
    """Em que linha da tela o vermelho de `longa.html` vira verde, no meio da largura."""
    largura, pontos = aparelho.imagem_crua()
    altura = len(pontos) // 4 // largura

    def cor(y):
        i = (y * largura + largura // 2) * 4
        return max(range(3), key=lambda c: pontos[i + c]) if max(pontos[i:i + 3]) - min(pontos[i:i + 3]) > 120 else None
    cores = [cor(y) for y in range(altura)]
    return next((y for y in range(1, altura) if cores[y] == 1 and cores[y - 1] == 0), None)


def arraste(x, de, ate, passos=8):
    """Os comandos de um dedo que anda, chega devagar e só então solta: a página para onde ele a deixou. Quem
    solta de repente deixa um embalo, e o motor adianta alguns pontos para acompanhar um dedo rápido."""
    perto = ate + (8 if de > ate else -8)
    lugares = [*(de + (perto - de) * n / passos for n in range(1, passos + 1)), *(perto + (ate - perto) * n / 4 for n in range(1, 5))]
    return "; ".join([f"input motionevent DOWN {x} {round(de)}", *(f"input motionevent MOVE {x} {round(y)}" for y in lugares),
                      "sleep 0.3", f"input motionevent UP {x} {round(ate)}"])


@prova(BARRA, "O texto fica parado quando a barra some e volta")
def texto_parado(q):
    """O mesmo gesto com a função desligada e ligada: nas duas, o texto tem de parar na mesma altura da tela."""
    site = q.abrir(LONGA)
    alturas = {False: [], True: []}

    def medir(ligada, vez):
        q.cmd("funcao_ligar", id="barra_some", ligada=ligada)
        q.mudar_config()
        site.avaliar("scrollTo(0, 2000 - innerHeight * 0.75)")
        site.parou()
        exigir(q.barra_volta(), "a barra não estava inteira no começo")
        x, y, largura, altura = q.lugar(site)
        x, passos = round(x + largura / 2), []
        for nome, de, ate in (("descer", 0.7, 0.35), ("subir", 0.35, 0.7)):
            shell(arraste(x, y + altura * de, y + altura * ate))
            sumiu = q.barra_some(4) if ligada and nome == "descer" else False
            exigir(sumiu or q.barra_volta(), f"ao {nome}, a barra ficou no meio do caminho: {q.barra()}")
            controle(sumiu is (ligada and nome == "descer"), f"ao {nome}, com a função {'ligada' if ligada else 'desligada'}, a barra {'sumiu' if sumiu else 'não sumiu'}")
            site.parou()
            q.parada()
            if not vez:
                q.capturar(q.saida / f"texto-{'ligada' if ligada else 'desligada'}-{nome}.png")
            passos.append(fronteira())
        return passos
    try:
        for vez in range(3):
            for ligada in (False, True):
                alturas[ligada].append(medir(ligada, vez))
        sem, com = alturas[False], alturas[True]
        controle(None not in sum(sem + com, []), f"a fronteira das cores saiu da tela: {sem} e {com}")
        controle(all(desceu < subiu - 200 for desceu, subiu in sem), f"o gesto quase não moveu a página: a fronteira ficou em {sem}")
        # O começo do dedo nem sempre vale os mesmos pontos, com a barra ou sem ela: a régua são as três vezes em que ela não se mexe.
        for lado, quando in enumerate(("sumiu", "voltou")):
            certas = [passos[lado] for passos in sem]
            controle(max(certas) - min(certas) <= 60, f"sem a barra se mexer, o mesmo gesto já para em lugares diferentes: {certas}")
            for passos in com:
                pulou = min((passos[lado] - certa for certa in certas), key=abs)
                exigir(abs(pulou) <= 4, f"o texto pulou {pulou} pixels quando a barra {quando}; a fronteira devia ficar em uma das linhas {certas}, e ficou em {passos[lado]}")
    finally:
        q.cmd("funcao_ligar", id="barra_some", ligada=True)
        q.mudar_config()
    return f"três idas e voltas; as mesmas linhas da tela, {alturas[True]}, com e sem a barra sumir"


@prova(BARRA, "Quadro a quadro, a página cresce sob a barra sem pular nem deixar vão")
def quadro_a_quadro(q):
    """Com o dedo ainda arrastando, a página cresce por baixo da barra, e só então a barra sai. Um pulo de um quadro
    só não aparece no lugar em que o texto para: aqui, cada quadro da tela é lido."""
    escala = q.tela.avaliar("devicePixelRatio")
    largura, altura = (int(n) // quadros.FATOR for n in re.search(r"(\d+)x(\d+)\s*$", shell("wm size").strip()).groups())
    linha, x = quadros.LINHA * escala / quadros.FATOR, round(3 * escala / quadros.FATOR)

    def filmar(site, sentido, onde):
        """O dedo desce ou sobe a tela devagar, sem parar. Devolve os quadros e o que há neles. `onde` é o lugar da página
        com a barra inteira: sem ela a página é mais alta, e o dedo andaria mais."""
        lado, alto, larga, alta = onde
        de, ate = (0.8, 0.25) if sentido == "descer" else (0.25, 0.8)
        filme = quadros.gravar(largura, altura, arraste(round(lado + larga / 2), alto + alta * de, alto + alta * ate, 40))
        margens = q.tela.avaliar("['--m-cima', '--m-baixo'].map((n) => parseFloat(document.documentElement.style.getPropertyValue(n)) || 0)")
        comeca, acaba = (int(margens[0] * escala / quadros.FATOR) + 1, altura - int(margens[1] * escala / quadros.FATOR) - 1)
        textos = [quadros.ler(quadros.coluna(f, largura, x)[comeca:acaba], fundo) for f in filme]
        site.parou()
        return filme, textos

    q.mudar_config(estilo="console", tema="claro")
    # O fundo da barra, como a tela o mostra. Neste estilo, o risco dela é quase preto e a separa da página.
    fundo = q.tela.avaliar("""(() => {
      const tela = document.createElement('canvas').getContext('2d');
      tela.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--color-superficie');
      tela.fillRect(0, 0, 1, 1);
      return [...tela.getImageData(0, 0, 1, 1).data].slice(0, 3);
    })()""")
    problemas, no_caminho, lidos, andou = [], 0, 0, {}
    try:
        site = q.abrir(A + "/linhas.html")
        for vez in range(6):
            # Na primeira, a barra fica parada: é a conta de quanto o dedo leva a página.
            ligada = vez > 0
            if vez < 2:
                q.cmd("funcao_ligar", id="barra_some", ligada=ligada)
                q.mudar_config()
            no_meio(q, site)
            onde = q.lugar(site)
            for sentido in ("descer", "subir"):
                filme, textos = filmar(site, sentido, onde)
                escondida = q.barra_some(4) if ligada and sentido == "descer" else False
                controle(escondida or not ligada or sentido == "subir", "a barra não sumiu com o dedo arrastando")
                exigir(escondida or q.barra_volta(), f"ao {sentido}, a barra ficou no meio do caminho: {q.barra()}")
                barras = [len(t) - len(t.lstrip("=")) for t in textos]
                controle(sentido == "subir" or barras[0] > 20 and quadros.INTEIRA.fullmatch(textos[0]),
                         f"não sei ler a barra parada no começo do filme: {quadros.resumir(textos[0])}")
                errados, anda = quadros.olhar(textos, linha, sentido == "descer")
                lidos += len(filme)
                no_caminho += sum(0 < b < max(barras) - 1 for b in barras)
                if not ligada:
                    andou[sentido] = anda
                    controle(anda > 100, f"ao {sentido}, o dedo quase não levou a página: {anda * quadros.FATOR:.0f} pixels em {len(filme)} quadros")
                elif abs(anda - andou[sentido]) > 3:
                    errados[len(filme) - 1] = f"{errados.get(len(filme) - 1, '')} o texto andou {anda * quadros.FATOR:.0f} pixels, e com a barra parada anda {andou[sentido] * quadros.FATOR:.0f}".strip()
                if errados:
                    quais = sorted({m for n in list(errados)[:4] for m in range(n - 2, n + 3)})
                    quadros.guardar(q, f"quadro-{vez}-{sentido}", filme, largura, altura, quais)
                    problemas += [f"vez {vez}, ao {sentido}, quadro {n} de {len(filme)}: {o_que}" for n, o_que in errados.items()]
                elif vez == 1:
                    quadros.guardar(q, f"quadro-bom-{sentido}", filme, largura, altura, [n for n, b in enumerate(barras) if 0 < b < max(barras) - 1][:6])
        exigir(not problemas, f"{len(problemas)} quadros errados: " + "; ".join(problemas[:6]))
        controle(no_caminho >= 5, f"só {no_caminho} dos {lidos} quadros pegaram a barra a caminho: isto não prova nada")
        # E esta leitura vê mesmo os dois defeitos, quando a página os tem.
        site = q.abrir(A + "/linhas.html?estraga")
        no_meio(q, site)
        filme, textos = filmar(site, "descer", q.lugar(site))
        errados, _ = quadros.olhar(textos, linha, True)
        ditos = " ".join(errados.values())
        controle("recuou" in ditos and "faixa vazia" in ditos, f"a página que pula e some passou por boa: {errados}")
    finally:
        q.cmd("funcao_ligar", id="barra_some", ligada=True)
        q.mudar_config(estilo="vidro", tema="sistema")
    return f"{lidos} quadros em 5 idas e voltas, {no_caminho} com a barra a caminho; o texto só anda com o dedo, e a página encosta na barra"


@prova(BARRA, "No fim da página, a barra escondida não volta sozinha")
def no_fim(q):
    site = q.abrir(LONGA)
    fim = "scrollY + innerHeight >= document.documentElement.scrollHeight - 1"
    for vez in range(3):
        # De perto do fim, o embalo ainda está vivo quando a página acaba.
        desde = esconder(q, site, site.avaliar("document.documentElement.scrollHeight - innerHeight * 2.2"))
        for _ in range(8):
            if site.avaliar(fim):
                break
            q.rolar(site, "baixo")
            site.parou()
        controle(site.avaliar(fim), f"a página não chegou ao fim: está em {site.avaliar('scrollY')}")
        if not vez:
            q.fotografar("fim-chegou")
        # Quem continua puxando no fim também não a traz.
        q.rolar(site, "baixo")
        site.parou()
        exigir(not esperar(lambda: q.barra()[0] > 0.1, 2) and sentidos(q, desde) == ["baixo"],
               f"no fim da página, a barra voltou sem a pessoa subir: à vista, {q.barra()}; o motor contou {sentidos(q, desde)}")
        exigir(site.avaliar(fim), f"a página saiu do fim sozinha: está em {site.avaliar('scrollY')}")
        if not vez:
            q.fotografar("fim-parada")
        q.rolar(site, "cima")
        exigir(q.barra_volta(), "a pessoa subiu do fim, e a barra não voltou")
    return "três vezes; fica escondida no fim, e volta quando a pessoa sobe"


# ------------------------------------------------------------------ leitor de tela

SERVICO = "com.google.android.marvin.talkback/com.google.android.marvin.talkback.TalkBackService"
AJUSTES = ("enabled_accessibility_services", "accessibility_enabled", "touch_exploration_enabled")


def explorando():
    return "touchExplorationEnabled=true" in shell("dumpsys accessibility")


@contextlib.contextmanager
def leitor_de_tela(q):
    """O TalkBack ligado, com a exploração por toque. No fim, o aparelho volta a ser como era."""
    antes = {nome: shell(f"settings get secure {nome}").strip() for nome in AJUSTES}
    if "talkback" not in shell("pm list packages com.google.android.marvin.talkback"):
        raise NaoDeu("este Android não traz o TalkBack")
    controle(not explorando(), "a exploração por toque já estava ligada")

    def ligar():
        shell(f"settings put secure enabled_accessibility_services {SERVICO}; settings put secure accessibility_enabled 1")
        exigir(esperar(explorando, 30, 0.5), "o TalkBack não ligou a exploração por toque")
        # Na primeira vez, ele abre por cima a própria apresentação, e pode pedir permissões depois dela.
        for _ in range(5):
            if not esperar(lambda: not q.na_frente(), 5, 0.5):
                break
            q.lancar()
            esperar(q.na_frente, 10)
        controle(q.na_frente(), f"o app não voltou para a frente do TalkBack: está {na_frente()}")
    try:
        yield ligar
    finally:
        shell("; ".join(f"settings delete secure {nome}" if valor in ("null", "") else f"settings put secure {nome} {valor}" for nome, valor in antes.items()))
        desligou = esperar(lambda: not explorando(), 20, 0.5)
        q.lancar()
        esperar(q.na_frente, 10)
        exigir(desligou, "o TalkBack não desligou no fim")


@prova(BARRA, "Com o leitor de tela, a barra nunca some")
def com_leitor(q):
    """O leitor não deixa rolar com um dedo só, mas o gesto do roteiro entra por baixo dele, e a tecla também rola."""
    site = q.abrir(LONGA)
    with leitor_de_tela(q) as ligar:
        # A barra já está escondida quando o leitor liga.
        desde = esconder(q, site)
        ligar()
        exigir(q.barra_volta(10), f"o leitor de tela ligou, e a barra continua escondida; o motor contou {sentidos(q, desde)}")
        for vez in range(4):
            desde, antes = no_meio(q, site), site.avaliar("scrollY")
            if vez % 2:
                tecla("PAGE_DOWN")
            else:
                q.rolar(site, "baixo")
            controle(site.esperar(f"scrollY > {antes + 100}", 6), "com o leitor ligado, a página não desceu")
            site.parou()
            exigir(not q.barra_some(1.5) and "baixo" not in sentidos(q, desde), f"com o leitor ligado, a barra sumiu; o motor contou {sentidos(q, desde)}")
    # Sem ele, tudo volta a ser como antes.
    esconder(q, site)
    q.rolar(site, "cima")
    exigir(q.barra_volta(), "sem o leitor, a barra não voltou")
    abrir_menu(q)
    fechar_menu(q)
    return "ligar o leitor traz a barra escondida; com ele, quatro rolagens e ela não sai; sem ele, volta a sumir"
