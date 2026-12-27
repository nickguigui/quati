"""O vidro do estilo Liquid Glass: onde ele entra, como sai, e o que a pessoa vê enquanto isso.

Ele é montado escondido, com a versão simples à vista e respondendo, e depois as duas trocam de lugar. Em uma máquina
sem placa de vídeo isso leva muitos segundos, e a demora vai no resultado: no celular é outra. Nenhuma prova daqui passa
sem ter visto o vidro.
"""

import contextlib
import statistics
import time

from .aparencia import escolher, exigir_encaixe
from .inspecao import Desligou, ErroNaPagina
from .qoto import a_vista, esperar
from .relatorio import controle, exigir
from .roteiro import VIDRO, W, prova
from .servidor import A
from .uso import BARRAS, abrir_menu, fechar_menu

#: Quanto esperar pelo vidro. O próprio app desiste de preparar a placa em 30 s, e ainda falta desenhar as peças.
PRAZO = 100

#: Olha a tela dez vezes por segundo: em que ponto está o vidro, quando mudou, se em algum momento faltou barra, e se
#: alguma peça do vidro ficou sem desenho e sem o fundo liso que ela tem enquanto espera por ele.
OLHO = r"""(() => {
  if (window.__olho) return;
  const olho = window.__olho = { fases: [], faltou: 0, seguidas: 0, parou: 0, nuas: 0 };
  const inteira = (e) => {
    const r = e.firstElementChild.getBoundingClientRect();
    return r.top > -2 && r.bottom < innerHeight + 2 && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  };
  // `transparent` e `rgba(…)` vêm com vírgulas; as cores misturadas, com barra.
  const opaca = (cor) => Number(cor.match(/^rgba\(.*, *([\d.]+)\)$|\/ *([\d.]+)/)?.slice(1).find(Boolean) ?? 1);
  const nua = (e) => !e.hasAttribute('data-glass-ready') && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && opaca(getComputedStyle(e).backgroundColor) < 0.5;
  let antes = performance.now();
  const olhar = () => {
    const agora = performance.now(), vidro = document.querySelector('[data-vidro]:has([data-barra])');
    if (document.hidden) return void (antes = agora);
    olho.parou = Math.max(olho.parou, agora - antes);
    antes = agora;
    const fase = !vidro ? 'fora' : vidro.matches('[data-oculto]') ? 'montando' : vidro.matches('[data-guardado]') ? 'guardado' : 'vidro';
    if (olho.fases.at(-1)?.[0] !== fase) olho.fases.push([fase, Math.round(agora)]);
    olho.seguidas = [...document.querySelectorAll(BARRAS)].some(inteira) ? 0 : olho.seguidas + 1;
    olho.faltou = Math.max(olho.faltou, olho.seguidas);
    if (fase === 'vidro') olho.nuas = Math.max(olho.nuas, [...document.querySelectorAll('[data-vidro] [data-barra] [data-glass-host]')].filter(nua).length);
  };
  setInterval(olhar, 100);
  document.addEventListener('visibilitychange', () => (antes = performance.now()));
  olhar();
})()""".replace("BARRAS", repr(a_vista("[data-barra]")))

#: Quantas peças de vidro há à vista, e quantas delas ainda não têm desenho.
PECAS = """(() => {
  const pecas = [...document.querySelectorAll('[data-vidro]:not([inert]) [data-barra] [data-glass-host]')].filter((e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
  const vazia = (peca) => {
    const de = peca.querySelector('canvas'), para = document.createElement('canvas');
    if (!peca.hasAttribute('data-glass-ready') || !de?.width) return true;
    [para.width, para.height] = [40, 10];
    const lapis = para.getContext('2d', { willReadFrequently: true });
    lapis.drawImage(de, 0, 0, 40, 10);
    return !lapis.getImageData(0, 0, 40, 10).data.some((v, i) => i % 4 === 3 && v > 200);
  };
  return [pecas.length, pecas.filter(vazia).length];
})()"""

#: Se o menu aberto é o de vidro.
MENU_DE_VIDRO = f"!!document.querySelector('{a_vista('[role=menu]')}').closest('[data-vidro]')"

#: Duas linhas de pontos no corpo do campo de endereço, acima e abaixo da letra e do ícone.
PONTOS = f"""(() => {{
  const r = document.querySelector('{a_vista('[data-campo]')}').getBoundingClientRect();
  return [0.14, 0.86].flatMap((linha) => Array.from({{ length: 40 }}, (_, i) => [(r.left + r.height / 2 + (r.width - r.height) * i / 39) * devicePixelRatio, (r.top + r.height * linha) * devicePixelRatio]));
}})()"""
#: Esconde o que o vidro pinta, e só isso, ou o devolve. Termina com a mudança já na tela.
PINTAR = """((sim) => {
  window.__sem ??= document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '[data-vidro] canvas { opacity: 0 !important }' }));
  __sem.disabled = sim;
  return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))));
})(%s)"""


@contextlib.contextmanager
def antes_da_interface(q, js):
    """`js` roda antes dela, a cada vez que ela recarrega."""
    q.tela.pedir("Page.enable")
    numero = q.tela.pedir("Page.addScriptToEvaluateOnNewDocument", source=js)["identifier"]
    try:
        yield
    finally:
        with contextlib.suppress(Desligou, ErroNaPagina):
            q.tela.pedir("Page.removeScriptToEvaluateOnNewDocument", identifier=numero)


def fase(q):
    q._tentar(OLHO)
    fases = q._tentar("window.__olho?.fases")
    return fases[-1][0] if fases else None


def placa(q):
    """Quem desenha nesta máquina, para a mensagem dizer por que o vidro não veio."""
    return q._tentar("""(() => {
      const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
      const nome = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'nenhuma, sem WebGL 2';
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return nome;
    })()""") or "desconhecida"


def no_campo(q):
    x, y = q.canto_da_interface()
    return q.cores_na_tela([(x + a, y + b) for a, b in q.tela.avaliar(PONTOS)])


def distancia(uma, outra):
    return max(abs(a - b) for a, b in zip(uma, outra))


def varia(q):
    """Quanto a cor muda de um ponto a outro do corpo do campo, na tela de verdade, de 0 a 255. A versão simples é lisa."""
    q.parada()
    cores = no_campo(q)
    return max(distancia(a, b) for a in cores for b in cores)


def ver_pintura(q, quando):
    """O vidro está na tela de verdade: aparecem nele as faixas de trás, e não é só o fundo sem vidro nenhum por cima."""
    muda = varia(q)
    com = no_campo(q)
    try:
        q.tela.avaliar(PINTAR % "false")
        sem = no_campo(q)
    finally:
        q.tela.avaliar(PINTAR % "true")
    pinta = statistics.median(distancia(a, b) for a, b in zip(com, sem))
    exigir(muda >= 20, f"{quando}: o app diz que o vidro está na tela, e o campo é liso nela: a cor muda {muda} de um ponto a outro")
    exigir(pinta >= 12, f"{quando}: o app diz que o vidro está na tela, e ela mostra só o fundo: tirar o vidro muda a cor em {pinta}")
    return f"a cor muda {muda} dentro do campo, e {pinta:.0f} sem o vidro"


def ver_vidro(q, quando, prazo=PRAZO):
    """Espera o vidro aparecer, e confere que ele está desenhado. Devolve quantos segundos levou desde agora."""
    comeco = time.monotonic()
    chegou = esperar(lambda: fase(q) == "vidro", prazo, 0.2)
    levou = time.monotonic() - comeco
    exigir(chegou, f"{quando}: o vidro não apareceu em {levou:.0f} s; passou por {q.tela.avaliar('__olho.fases')}, e a placa é {placa(q)}")
    exigir(esperar(lambda: (p := q._tentar(PECAS)) and p[0] >= 3 and not p[1], 10), f"{quando}: há peça de vidro sem desenho: [peças, vazias] = {q.tela.avaliar(PECAS)}")
    return levou


def por(q, prazo=PRAZO, **escolhas):
    """Recomeça a interface com estas escolhas e espera o vidro. Devolve quanto levou desde a abertura, contado pela página."""
    q.mudar_config(estilo="vidro", **escolhas)
    ver_vidro(q, f"com {escolhas}", prazo)
    return next(quando for nome, quando in q.tela.avaliar("__olho.fases") if nome == "vidro") / 1000


def nao_vem(q, levou):
    """Espera o tempo que ele levou da outra vez, e mais um pouco: antes disso, não ter vindo não diz nada."""
    return not esperar(lambda: fase(q) in ("montando", "vidro"), levou + 5)


#: Se cada barra à vista é de vidro, e se o vidro guardado deixou alguma peça aparecendo.
QUAIS = f"""[[...document.querySelectorAll('{a_vista('[data-barra]')}')].map((e) => !!e.closest('[data-vidro]')),
  [...document.querySelectorAll('[data-vidro][data-guardado] [data-glass-host]')].some((e) => e.checkVisibility({{ checkOpacity: true, checkVisibilityCSS: true }}))]"""


def so_simples(q, quando, prazo=8):
    """As barras à vista são as simples, e há barra."""
    visto = [None]

    def certo():
        visto[0] = [fase(q), *q.tela.avaliar(QUAIS)]
        agora, de_vidro, vazou = visto[0]
        return agora != "vidro" and de_vidro and not any(de_vidro) and not vazou
    exigir(esperar(certo, prazo), f"{quando}: devia haver só a versão simples, e há {visto[0]} (onde está o vidro, se cada barra é dele, se o guardado aparece)")


def nunca_nua(q, quando):
    nuas = q.tela.avaliar("__olho.nuas")
    exigir(not nuas, f"{quando}: {nuas} peças de vidro ficaram sem fundo nenhum, com os botões soltos sobre as faixas")


def nunca_faltou(q, quando):
    nunca_nua(q, quando)
    olho = q.tela.avaliar("({ ...__olho })")
    exigir(olho["faltou"] < 4, f"{quando}: a tela ficou {olho['faltou'] / 10:.1f} s sem barra nenhuma; o vidro passou por {olho['fases']}")
    return olho


@prova(VIDRO, W, "O vidro fica só na tela inicial, e volta com ela")
def so_na_inicial(q):
    try:
        q.mudar_config(estilo="vidro", vidro="simples")
        so_simples(q, "com Simples")
        lisa = varia(q)
        controle(lisa <= 6, f"na versão simples, o campo devia ser liso, e a cor muda {lisa} de um ponto a outro")
        q.fotografar("vidro-0-simples")
        levou = por(q, vidro="ligado")
        q.fotografar("vidro-1-inicial")
        vidro = ver_pintura(q, "na tela inicial")

        site = q.abrir(A + "/bordas.html")
        so_simples(q, "com um site aberto")
        exigir_encaixe(q, site, "com o vidro ligado e um site aberto")
        abrir_menu(q)
        exigir(not q.tela.avaliar(MENU_DE_VIDRO), "sobre um site, o menu é de vidro")
        q.fotografar("vidro-2-site")
        fechar_menu(q)
        q.tocar("button", "barra.inicio")
        exigir(esperar(lambda: q.abas()[0] == 0, 8), "Início não foi para a tela inicial")
        volta = ver_vidro(q, "de volta à tela inicial", 30)
        ver_pintura(q, "de volta à tela inicial")
        abrir_menu(q)
        exigir(q.tela.avaliar(MENU_DE_VIDRO), "com o vidro à vista, o menu não é de vidro")
        q.fotografar("vidro-3-menu")
        fechar_menu(q)

        anonima = q.abrir(A + "/nada.html", anonima=True)
        so_simples(q, "na aba anônima")
        q.pagina("fechar", aba=anonima.aba)
        parou = nunca_faltou(q, "entre a tela inicial e os sites")["parou"] / 1000
    finally:
        q.mudar_config(vidro="auto")
    return f"apareceu {levou:.0f} s depois de abrir, e na volta do site em {volta:.1f} s; {vidro}; a maior parada da tela foi de {parou:.1f} s"


@prova(VIDRO, W, "Usar versão simples tira o vidro na hora, e a escolha fica")
def tirar_e_por(q):
    def guardado(quer, quando):
        exigir(esperar(lambda: q.cmd("config_ler")["vidro"] == quer, 5), f"{quando}: devia ficar guardado “{quer}”, e está “{q.cmd('config_ler')['vidro']}”")

    def fechar_e_abrir():
        q.matar()
        q.abrir_app()

    demoras = []

    def saiu(quando):
        comeco = time.monotonic()
        so_simples(q, quando)
        demoras.append(time.monotonic() - comeco)
    try:
        levou = por(q, vidro="ligado")
        q.menu("vidro.usar_simples")
        saiu("depois de Usar versão simples")
        guardado("simples", "pelo menu")
        fechar_e_abrir()
        exigir(q.achar("button", "barra.menu"), "depois de reabrir, a tela inicial não apareceu")
        exigir(nao_vem(q, levou), "o vidro voltou depois de fechar e abrir o app")
        q.menu("vidro.usar")
        guardado("ligado", "de volta, pelo menu")
        ver_vidro(q, "depois de Usar vidro")
        fechar_e_abrir()
        ver_vidro(q, "com o vidro ligado, depois de fechar e abrir")
        # Em Ajustes, são três.
        escolher(q, "vidro.simples")
        saiu("depois de marcar Simples em Ajustes")
        guardado("simples", "por Ajustes")
        nunca_faltou(q, "ao tirar o vidro")
    finally:
        q.mudar_config(vidro="auto")
    return f"pelo menu e por Ajustes, em {demoras[0]:.1f} e {demoras[1]:.1f} s; as duas escolhas continuam depois de fechar e abrir"


@prova(VIDRO, W, "Sem vidro, nenhum arquivo dele é pedido")
def sem_pedir(q):
    pedidos = "performance.getEntriesByType('resource').map((r) => r.name.split('/').pop())"

    def usar(escolhas):
        """Uma volta comum: menu e Ajustes. Devolve os arquivos pedidos desde que a interface abriu."""
        q.mudar_config(**escolhas)
        abrir_menu(q)
        q.tocar("menuitem", "ajustes.titulo")
        exigir(q.achar("heading", "ajustes.titulo"), "a tela Ajustes não abriu")
        q.recuar()
        exigir(esperar(lambda: not q.ha("heading", "ajustes.titulo"), 6), "a tela Ajustes não fechou")
        q.parada()
        time.sleep(1.5)  # o app só vai buscar o vidro depois da primeira tela, e aqui a prova é que nada venha
        return set(q.tela.avaliar(pedidos))
    try:
        simples = usar({"estilo": "vidro", "vidro": "simples"})
        q.mudar_config(vidro="ligado")
        ver_vidro(q, "com Ligado")
        todos = set(q.tela.avaliar(pedidos))
        dele = {nome for nome in todos if nome.split("-")[0] in ("regente", "engine", "vidro", "poupar")}
        controle({nome.split("-")[0] for nome in dele} >= {"regente", "engine", "vidro"} and any(n.endswith(".css") for n in dele),
                 f"com o vidro, só foram pedidos {sorted(todos)}")
        exigir(not simples & dele, f"em Simples, foram pedidos {sorted(simples & dele)}")
        controle(todos - simples <= dele, f"o vidro pede arquivos que esta prova não conhece: {sorted(todos - simples - dele)}")
        for estilo in ("console", "pontos", "estudio"):
            veio = usar({"estilo": estilo, "vidro": "ligado"}) & dele
            exigir(not veio, f"no estilo {estilo}, foram pedidos {sorted(veio)}")
    finally:
        q.mudar_config(estilo="vidro", vidro="auto")
    return f"em Simples e nos outros três estilos; com o vidro são {len(dele)} arquivos a mais"


#: Faz o app acreditar em uma placa de vídeo. O resto é o vidro de verdade, desenhado como esta máquina consegue.
PLACA_BOA = """(() => {
  const abrir = HTMLCanvasElement.prototype.getContext, ler = WebGL2RenderingContext.prototype.getParameter;
  HTMLCanvasElement.prototype.getContext = function (tipo, o) { return abrir.call(this, tipo, tipo === 'webgl2' ? { ...o, failIfMajorPerformanceCaveat: false } : o); };
  WebGL2RenderingContext.prototype.getParameter = function (n) { return n === 0x9246 ? 'Placa de prova' : ler.call(this, n); };
})()"""
#: Cada abertura e cada fechamento do menu para a tela por quase meio segundo.
TRAVAR = """(() => {
  let aberto = null;
  new MutationObserver(() => {
    const agora = !!document.querySelector('[data-vidro]:not([inert]) [data-abre-menu][aria-expanded=true]');
    if (aberto !== null && agora !== aberto) setTimeout(() => { for (const fim = performance.now() + 450; performance.now() < fim;); }, 60);
    aberto = agora;
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
})()"""


@prova(VIDRO, W, "No Automático, vidro que trava vira versão simples, com aviso")
def trava(q):
    aviso = q.texto("aviso.vidro_lento")

    def nota(motivo):
        """A linha embaixo da escolha, em Ajustes, conta por que não há vidro."""
        q.menu("ajustes.titulo")
        exigir(q.achar("radio", "vidro.auto"), "Ajustes não mostra a escolha do vidro")
        tem = esperar(lambda: q.texto(motivo) in q.tela.avaliar("document.body.innerText"), 5)
        q.fotografar(motivo.replace(".", "-"))
        q.recuar()
        exigir(esperar(lambda: not q.ha("heading", "ajustes.titulo"), 6), "a tela Ajustes não fechou")
        exigir(tem, f"Ajustes não diz “{q.texto(motivo)}”")
    try:
        # Sem placa de vídeo, o Automático nem tenta. É o caso das máquinas de prova.
        q.mudar_config(estilo="vidro", vidro="auto")
        nome = placa(q)
        controle(any(p in nome.lower() for p in ("swiftshader", "software", "basic render", "llvmpipe")), f"esta máquina tem placa de vídeo, {nome}: aqui o Automático usa o vidro")
        abrir_menu(q)
        exigir(q.achar("menuitem", "vidro.usar"), f"com a placa {nome}, o Automático devia ficar na versão simples e oferecer o vidro")
        fechar_menu(q)
        so_simples(q, f"no Automático, com a placa {nome}")
        nota("vidro.placa")

        with antes_da_interface(q, PLACA_BOA):
            levou = por(q, vidro="auto")
        q.tela.avaliar(TRAVAR)
        voltas = 0
        while fase(q) == "vidro" and voltas < 6:
            abrir_menu(q)
            fechar_menu(q)
            voltas += 1
            # O app mede 0,7 s de cada movimento, e só então decide.
            esperar(lambda: fase(q) != "vidro" or aviso in q.tela.avaliar("document.body.innerText"), 1.5)
        exigir(esperar(lambda: aviso in q.tela.avaliar("document.body.innerText"), 6), f"o menu travou {2 * voltas} vezes, e o app não avisou; o vidro passou por {q.tela.avaliar('__olho.fases')}")
        q.fotografar("vidro-lento-aviso")
        so_simples(q, "depois do aviso")
        nunca_faltou(q, "ao trocar sozinho")
        abrir_menu(q)
        exigir(q.achar("menuitem", "vidro.usar"), "depois da troca, o menu não oferece o vidro de volta")
        fechar_menu(q)
        exigir(q.cmd("config_ler")["vidro"] == "auto", "o app mudou a escolha da pessoa")
        nota("vidro.lento")
        # Ele se lembra, e não tenta de novo na próxima abertura, nem com a placa de prova.
        with antes_da_interface(q, PLACA_BOA):
            q.mudar_config()
        exigir(nao_vem(q, levou), "o app esqueceu que o vidro travava, e montou de novo")
        nota("vidro.lento")
    finally:
        q.tela.avaliar("void localStorage.removeItem('vidro')")
        q.mudar_config(vidro="auto")
    return f"com {nome}, nem tenta e explica; fingindo uma placa, o vidro veio em {levou:.0f} s e saiu depois de {2 * voltas} travadas"


#: Guarda cada placa que o app pede, para a prova poder tomar uma de volta, como o sistema toma.
PLACAS = """(() => {
  const abrir = HTMLCanvasElement.prototype.getContext;
  window.__placas = [];
  HTMLCanvasElement.prototype.getContext = function (tipo, o) {
    const gl = abrir.call(this, tipo, o);
    if (tipo === 'webgl2' && gl && !__placas.includes(gl)) __placas.push(gl);
    return gl;
  };
})()"""


@prova(VIDRO, W, "Guardar o app e voltar não some com as barras do vidro")
def guardar_e_voltar(q):
    vezes = []

    def usavel(quando):
        """O menu abre e fecha, e em nenhum momento faltou barra."""
        abrir_menu(q)
        fechar_menu(q)
        nunca_faltou(q, quando)
    try:
        with antes_da_interface(q, PLACAS):
            por(q, vidro="ligado")
        for como in q.GUARDAR:
            quando = f"de volta depois de {como}"
            q.guardar(como)
            time.sleep(3)
            q.trazer_de_volta()
            comeco = time.monotonic()
            exigir(esperar(lambda: q.tela.avaliar("!document.hidden"), 10), f"{quando}: a interface não sabe que voltou à tela")
            exigir(q.achar("button", "barra.menu"), f"{quando}: não há barras")
            usavel(quando)
            ver_vidro(q, quando)
            vezes.append(f"{como}, {time.monotonic() - comeco:.0f} s")
            usavel(quando)
        q.fotografar("vidro-de-volta")
        # O sistema também toma a placa com o app na frente.
        q.tela.avaliar("void __placas.filter((gl) => !gl.isContextLost()).forEach((gl) => gl.getExtension('WEBGL_lose_context').loseContext())")
        exigir(esperar(lambda: fase(q) != "vidro", 5, 0.05), "perdi a placa de propósito, e o app continua mostrando o vidro sem ela")
        so_simples(q, "sem a placa")
        usavel("sem a placa")
        comeco = time.monotonic()
        ver_vidro(q, "depois de perder a placa")
        vezes.append(f"placa tomada, {time.monotonic() - comeco:.0f} s")
        ver_pintura(q, "depois de perder a placa")
        nunca_faltou(q, "no fim")
    finally:
        q.mudar_config(vidro="auto")
    return "até o vidro voltar: " + "; ".join(vezes) + "; sempre com barras e com o menu abrindo"


@prova(VIDRO, W, "Na primeira abertura, as barras de vidro mostram a escolha")
def na_primeira(q):
    try:
        q.mudar_config(estilo="vidro", vidro="ligado", primeiraVez=True)
        q.tocar("button", "primeira.continuar")
        exigir(q.achar("heading", "primeira.estilo"), "o segundo passo não apareceu")
        q.tocar("button", "primeira.continuar")
        exigir(q.achar("heading", "primeira.barra"), "o terceiro passo não apareceu")
        levou = ver_vidro(q, "no passo das barras")
        q.fotografar("vidro-4-primeira")
        trocas = 0
        junta = q.tela.avaliar("matchMedia('(orientation: landscape), (min-width: 900px)').matches")
        # Quatro voltas, cada troca assim que a anterior se desenhou: as peças novas chegam com as velhas ainda saindo.
        for barra, lados in (("cima", ["cima"]), ("baixo", ["baixo"]), ("dividida", ["cima"] if junta else ["baixo", "cima"])) * 4:
            q.tocar("radio", "aparencia." + barra)
            exigir(esperar(lambda: [lado for lado, _ in q.tela.avaliar(BARRAS)] == lados, 6), f"escolhi {barra}, e as barras à vista são {q.tela.avaliar(BARRAS)}")
            ver_vidro(q, f"com a barra em {barra}", 10)
            trocas += 1
        nunca_nua(q, "ao trocar a barra de lugar")
        q.tocar("button", "primeira.continuar")
        exigir(q.achar("heading", "primeira.busca"), "o passo da pesquisa não apareceu")
        exigir(esperar(lambda: not q.tela.avaliar(BARRAS), 5), f"as barras continuaram na frente depois do passo delas: {q.tela.avaliar(BARRAS)}")
    finally:
        q.mudar_config(vidro="auto", primeiraVez=False)
    return f"apareceu {levou:.0f} s depois de chegar ao passo, e acompanhou {trocas} trocas de posição seguidas"
