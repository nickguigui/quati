"""O app dirigido de fora: a interface, os comandos dela e cada site aberto, pela inspeção do motor.

Nada disto está no app. O que muda de um sistema para o outro (abrir, fechar, tocar, onde o motor
ouve) está em `android/qoto.py` e `windows/qoto.py`.
"""

import itertools
import json
import re
import time
from pathlib import Path

from .inspecao import Desligou, ErroNaPagina, SemResposta
from .relatorio import Reprovou

IDIOMAS = Path(__file__).resolve().parents[2] / "idiomas"

# Copia para uma lista tudo que o Rust manda à interface. A interface recebe igual.
DIARIO = """(() => {
  if (window.__provas) return true;
  const chamadas = window.__TAURI_INTERNALS__?.callbacks;
  if (!chamadas) return false;
  const lista = [];
  window.__provas = lista;
  const curto = (o) => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'string' && v.length > 5000 ? v.slice(0, 5000) : v)));
  chamadas.get = function (id) {
    const f = Map.prototype.get.call(this, id);
    return f && ((d) => {
      const m = d && typeof d === 'object' && 'message' in d ? d.message : d;
      if (m && typeof m === 'object' && typeof m.tipo === 'string') lista.push(curto(m));
      else if (typeof m === 'string' && m.length < 100) lista.push({ tipo: 'resposta', texto: m });
      return f(d);
    });
  };
  return true;
})()"""


#: As escolhas de quem acabou de instalar, menos o idioma, que aqui é sempre o português.
PADRAO = {
    "idioma": "pt-BR", "busca": "duckduckgo", "modo": "navegador", "animacoes": "completas", "tema": "sistema",
    "noite": {"de": 19 * 60, "ate": 7 * 60}, "estilo": "vidro", "vidro": "auto", "destaque": "padrao",
    "barra": "dividida", "organizacao": "classica",
    "sons": {"volume": 60, "abas": True, "menus": True, "botoes": True, "chaves": True, "tema": True},
}

def a_vista(seletor):
    """Só o que é do conjunto de barras que a pessoa vê. O de vidro é montado escondido, com o outro à vista, e fica
    guardado enquanto há um site aberto: nos dois casos ele é `inert`."""
    return f"{seletor}:not([data-vidro][inert] *)"


# O canal dos eventos é o que sobra na lista de chamadas depois que os comandos respondem.
PRONTA = "document.getElementById('raiz')?.childElementCount > 0 && window.__TAURI_INTERNALS__?.callbacks?.size > 0"


def esperar(pergunta, prazo=10, passo=0.15):
    """O primeiro valor verdadeiro, ou `None`. Espera por um sinal, e não por um tempo fixo."""
    fim = time.monotonic() + prazo
    while True:
        achado = pergunta()
        if achado:
            return achado
        if time.monotonic() >= fim:
            return None
        time.sleep(passo)


class SemAparelho(Exception):
    """O sistema não respondeu ao roteiro."""


class Recusou(Exception):
    """O app respondeu com um código de erro."""

    def __init__(self, codigo):
        super().__init__(codigo)
        self.codigo = codigo


class App:
    """O que cada sistema completa: `processo`, `lancar`, `matar`, `conectar`, `_alvos`, `_sessao`,
    `digitar(texto)`, `clicar(x, y)` em pixels da tela, `rolar(site, sentido)` como a pessoa, e onde a página de
    um site começa nela, em `canto(site)`. O Enter vai em `digitar` como quebra de linha. Para a aparência,
    `dar_forma(forma)`, `tema_do_aparelho(escuro)`, `escolher_arquivo(nome, endereco)` no seletor já pedido,
    `cores_na_tela(pontos)`, `guardar(como)` e `trazer_de_volta()`."""

    #: Respostas à página hostil que mudam neste sistema.
    HOSTIL = {}
    #: Funções que neste sistema não fazem nada, e por isso ficam sem chave na tela.
    SEM_CHAVE = ()
    #: Quanto o sistema demora para largar os arquivos da última aba anônima.
    SOLTA_ANONIMA = 0
    #: Quanto esperar para o motor gravar os dados de uma aba anônima aberta. Zero: ele nunca grava.
    GRAVA_ANONIMA = 40
    #: O motor entrega o nome de um download em latin-1 já sem os acentos.
    PERDE_LATIN1 = False
    #: Quem baixa é o sistema, com um segundo pedido. O motor só conta a ele o endereço.
    BAIXA_COM_OUTRO_PEDIDO = True
    #: Um endereço proibido nem tira a página do lugar. Senão, a aba tem de mostrar o erro.
    PROIBIDO_FICA = False
    #: Quantos segundos a barra pode levar até estar pronta para digitar. `None`: não há medidas para dizer.
    TETO_DA_BARRA = None
    #: As formas da tela que `dar_forma` sabe pôr. A primeira é a de sempre, que `None` devolve.
    FORMAS = ()
    #: A mais estreita delas.
    ESTREITA = None
    #: O sistema abre um teclado na tela.
    TECLADO = False
    #: Os jeitos de tirar o app da frente que `guardar` conhece.
    GUARDAR = ()

    def __init__(self, servidor):
        self.servidor = servidor
        self.tela = None
        #: Quanto a interface levou para montar a tela, na última vez que abriu.
        self.demora = 0
        #: O máximo que a barra de endereço levou até estar pronta para digitar.
        self.desenhou = 0
        self.idioma = "pt-BR"
        #: O que a máquina de teste atrapalhou nesta prova. Vai junto no resultado.
        self.observacoes = []
        #: O código com que este motor recusa toda aba. Só a parte do motor antigo tem um.
        self.sem_abas = None
        self._fichas = itertools.count(1)
        self._sites = {}

    # --------------------------------------------------------------- abrir e fechar

    def abrir_app(self, *mais):
        self.lancar(*mais)
        self.conectar()

    def reabrir(self):
        """Do zero e sem abas guardadas, para uma prova não herdar as da outra."""
        self.fechar_tudo()
        self.recusa("abas_guardar", abas=[])
        self.matar()
        self.abrir_app()

    def do_zero(self):
        """Aberto, sem a primeira abertura e com tudo ligado."""
        self.matar()
        self.abrir_app()
        self.cmd("funcoes_padrao")
        self.cmd("config_mudar", **PADRAO, primeiraVez=False)
        self.idioma = "pt-BR"
        self.reabrir()

    def soltar(self):
        for s in [self.tela, *self._sites.values()]:
            if s:
                s.fechar()
        self.tela, self._sites = None, {}

    def canto_da_interface(self):
        return 0, 0

    def entrar(self, prazo=40):
        """Começa a conversa com a interface, que já abriu ou está abrindo."""
        comeco = time.monotonic()
        alvo = esperar(self._interface, prazo, 0.3)
        if not alvo:
            raise Desligou("a interface não apareceu")
        self.tela = self._sessao(alvo["id"])
        if not esperar(lambda: self._tentar(PRONTA), prazo):
            raise Desligou(f"a interface abriu, mas não montou a tela em {prazo} s")
        self.demora = time.monotonic() - comeco
        self.tela.avaliar(DIARIO)

    def mudar_config(self, **escolhas):
        """Muda por fora e recarrega só a interface, que lê as escolhas quando começa. As páginas dos sites ficam
        como estão."""
        self.cmd("config_mudar", **escolhas)
        self.tela.avaliar("window.__velha = true; void setTimeout(() => location.reload(), 0)")
        if not esperar(lambda: self._tentar("!window.__velha && " + PRONTA), 40):
            raise Desligou("a interface não voltou depois de recarregar")
        self.tela.avaliar(DIARIO)
        self.ler_idioma()

    def _tentar(self, js):
        """Sem resposta ainda não é defeito: quem responde é o mesmo fio que desenha a primeira tela, e no
        emulador ela já levou 10 s. Quem chama tem o prazo final, e uma página que fechou continua sendo erro."""
        try:
            return self.tela.avaliar(js, 5)
        except (ErroNaPagina, SemResposta):
            return None

    def _interface(self):
        return next((a for a in self._alvos() if re.match(r"https?://tauri\.localhost", a["url"])), None)

    # ------------------------------------------------------------- comandos e avisos

    def cmd(self, nome, prazo=20, **dados):
        r = self.tela.avaliar(
            f"window.__TAURI_INTERNALS__.invoke({json.dumps(nome)}, {json.dumps(dados)})"
            ".then((ok) => ({ ok }), (erro) => ({ erro: String(erro) }))", prazo)
        if "erro" in r:
            raise Recusou(r["erro"].split(":")[0].strip())
        return r.get("ok")

    def pagina(self, nome, **dados):
        return self.cmd("plugin:paginas|" + nome, **dados)

    def recusa(self, nome, **dados):
        """O código com que o comando foi recusado, ou `None` se ele aceitou."""
        try:
            self.cmd(nome, **dados)
        except Recusou as e:
            return e.codigo
        return None

    def marca(self):
        """Quantos avisos já chegaram. Serve para olhar só os que vierem depois."""
        return self.tela.avaliar("window.__provas.length")

    def avisos(self, tipo=None, desde=0, **campos):
        lista = self.tela.avaliar(f"window.__provas.slice({desde})")
        return [a for a in lista if (tipo is None or a["tipo"] == tipo) and all(a.get(c) == v for c, v in campos.items())]

    def aviso(self, tipo, desde, prazo=10, filtro=lambda a: True, **campos):
        """Espera o primeiro aviso assim que chegou depois da marca. `None` se não vier."""
        return esperar(lambda: next((a for a in self.avisos(tipo, desde, **campos) if filtro(a)), None), prazo)

    def ultimo(self, tipo, desde, **campos):
        """O último aviso assim, para a reprovação dizer onde parou."""
        return (self.avisos(tipo, desde, **campos) or [None])[-1]

    # -------------------------------------------------------------------------- abas

    def abas(self):
        """`(da frente, todas)`, como o motor contou por último."""
        ultimas = self.tela.avaliar("window.__provas.findLast((a) => a.tipo === 'abas') ?? null")
        if ultimas is None:
            # A interface abriu antes de nós. Uma aba em segundo plano faz o motor contar de novo.
            try:
                nova = self.pagina("abrir", url=f"{self.servidor}/nada.html?contagem", fundo=True)["aba"]
            except Recusou as e:
                if e.codigo != self.sem_abas:
                    raise
                return 0, []
            self.pagina("fechar", aba=nova)
            ultimas = self.tela.avaliar("window.__provas.findLast((a) => a.tipo === 'abas')")
        return ultimas["ativa"], ultimas["lista"]

    def abrir(self, url, **opcoes):
        """Abre uma aba e devolve a página dela, já carregada. A ficha no endereço diz qual é qual."""
        ficha = f"prova={next(self._fichas)}."
        endereco = f"{url}{'&' if '?' in url else '?'}{ficha}"
        aba = self.pagina("abrir", url=endereco, **opcoes)["aba"]
        return self.site(aba, lambda u: ficha in u)

    def site(self, aba, serve, prazo=15):
        alvo = esperar(lambda: next((a for a in self._alvos() if serve(a["url"])), None), prazo)
        if not alvo:
            abertos = [a["url"][:80] for a in self._alvos()]
            raise Reprovou(f"a página da aba {aba} não abriu; abertas: {abertos}")
        s = Site(self, aba, alvo["id"])
        s.pronta(prazo)
        return s

    def local(self, prazo=20, fora=()):
        """A aba de um HTML da pessoa que acabou de abrir."""
        def achar():
            return next((a for a in self._alvos() if ".local.qoto.invalid/" in a["url"] and a["id"] not in fora), None)
        alvo = esperar(achar, prazo)
        if not alvo:
            return None
        s = Site(self, 0, alvo["id"])
        s.pronta(prazo)
        s.aba = self.abas()[0]
        return s

    def abrir_local(self, endereco):
        """Abre um arquivo da pessoa pelo "Abrir com" e devolve a aba dele."""
        antes = self.locais()
        saida = self.abrir_com(endereco)
        site = self.local(fora=antes)
        if not site:
            raise Reprovou(f"o arquivo da pessoa não abriu; o sistema disse: {' '.join(str(saida).split())[:200]}")
        return site

    def locais(self):
        return [a["id"] for a in self._alvos() if ".local.qoto.invalid/" in a["url"]]

    def desobstruir(self):
        """Tira da frente o que é do sistema e cobriria o app. Nunca um aviso sobre o próprio app."""

    def fechou(self, serve):
        """Nenhuma página aberta serve mais. Se a inspeção não responde, não dá para dizer isso."""
        abertas = self._alvos()
        return bool(abertas) and not any(serve(a) for a in abertas)

    def sobre_a_anonima(self):
        """O que o app disse da limpeza feita ao abrir, se ele diz."""
        return ""

    def fechar_tudo(self):
        for aba in self.abas()[1]:
            self.recusa("plugin:paginas|fechar", aba=aba)
        for s in self._sites.values():
            s.fechar()
        self._sites = {}
        esperar(lambda: not self.abas()[1], 5)

    # ------------------------------------------------------------------------- tela

    def no_comeco(self):
        """Fecha telas, janelas e o menu, como a pessoa fecharia. Diz se chegou onde uma prova começa."""
        def livre():
            return self.ha("button", "barra.menu") and not self.ha("menuitem", "ajustes.titulo")
        for _ in range(4):
            if esperar(livre, 3):
                return True
            self.recuar()
        return False

    def texto(self, chave, **dados):
        """A frase do arquivo do idioma em uso, com as formas de plural já resolvidas pelo `n`."""
        frase = json.loads((IDIOMAS / f"{self.idioma}.json").read_text(encoding="utf-8")).get(chave)
        if frase is None:
            raise Reprovou(f"falta a chave {chave} em idiomas/{self.idioma}.json")
        if isinstance(frase, dict):
            # Em português e francês, zero conta como um.
            um = (0, 1) if self.idioma in ("pt-BR", "fr") else (1,)
            frase = frase.get("one" if dados.get("n") in um else "other", frase["other"])
        for nome, valor in dados.items():
            frase = frase.replace("{" + nome + "}", str(valor))
        return frase

    def achar(self, papel, chave, prazo=8, **dados):
        """Um controle da interface pelo que o leitor de tela diz: o papel e o nome."""
        return self.achar_nome(papel, self.texto(chave, **dados), prazo)

    def achar_nome(self, papel, nome, prazo=8):
        return esperar(lambda: self._achar_agora(papel, nome), prazo)

    def _achar_agora(self, papel, nome):
        try:
            raiz = self.tela.pedir("DOM.getDocument", depth=0)["root"]["nodeId"]
            nos = self.tela.pedir("Accessibility.queryAXTree", nodeId=raiz, role=papel)["nodes"]
        except ErroNaPagina:
            return None
        # `ignored` é o que está atrás de uma janela aberta: o leitor de tela não chega lá.
        nomes = [(str(n.get("name", {}).get("value", "")), n["backendDOMNodeId"]) for n in nos if not n.get("ignored")]
        # Em uma linha com explicação, ela vem no nome, depois dele.
        return next((no for n, no in nomes if n == nome), None) or next((no for n, no in nomes if n.startswith(nome + " ")), None)

    def ha(self, papel, chave, **dados):
        return self._achar_agora(papel, self.texto(chave, **dados)) is not None

    def marcada(self, papel, chave, **dados):
        """Se a chave ou a opção está ligada."""
        no = self.achar(papel, chave, **dados)
        if no is None:
            raise Reprovou(f"não achei na interface: {papel} “{self.texto(chave, **dados)}”")
        objeto = self.tela.pedir("DOM.resolveNode", backendNodeId=no)["object"]["objectId"]
        return self.tela.pedir("Runtime.callFunctionOn", objectId=objeto, returnByValue=True,
                               functionDeclaration="function () { return this.checked }")["result"]["value"]

    def tocar(self, papel, chave, prazo=8, **dados):
        """Toque de verdade, no meio do controle, depois que ele para de se mexer."""
        self.tocar_nome(papel, self.texto(chave, **dados), prazo)

    def tocar_nome(self, papel, nome, prazo=8):
        no = self.achar_nome(papel, nome, prazo)
        if no is None:
            raise Reprovou(f"não achei na interface: {papel} “{nome}”")
        self.tocar_no(no, lambda: self._achar_agora(papel, nome))

    def tocar_no(self, no, de_novo=None):
        """`de_novo` acha o controle outra vez, para quando a tela troca de barra entre achar e tocar."""
        antes = [None]

        def parado():
            nonlocal no
            antes.append(self._meio(no))
            if antes[-1] is None and de_novo:
                no = de_novo() or no
            return antes[-1] == antes[-2] and antes[-1]
        agora = esperar(parado, 12, 0.08)
        if not agora:
            raise Reprovou("o controle existe, mas não fica parado e descoberto na tela")
        escala = self.tela.avaliar("devicePixelRatio")
        x, y = self.canto_da_interface()
        self.clicar(x + agora[0] * escala, y + agora[1] * escala)

    def _meio(self, no):
        """Chaves e opções escondem o `input` e quem recebe o toque é o rótulo em volta.
        `None` enquanto ele cresce ou encolhe, porque uma janela abrindo fica um instante parada e pequena,
        e enquanto algo o cobre, como um aviso que ainda não saiu."""
        try:
            objeto = self.tela.pedir("DOM.resolveNode", backendNodeId=no)["object"]["objectId"]
            r = self.tela.pedir("Runtime.callFunctionOn", objectId=objeto, returnByValue=True, functionDeclaration="""function () {
              const e = this.closest?.('label') ?? this;
              const dentro = (r) => r.top >= 0 && r.bottom <= innerHeight;
              if (!dentro(e.getBoundingClientRect())) e.scrollIntoView({ block: 'center' });
              const r = e.getBoundingClientRect();
              if (e.offsetWidth && Math.abs(r.width - e.offsetWidth) > 1.5) return null;
              const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
              return r.width && r.height && e.contains(document.elementFromPoint(x, y)) ? [x, y] : null;
            }""")
            return r["result"].get("value")
        except ErroNaPagina:
            return None

    def parada(self):
        """Espera a interface ficar um tempo sem animação nenhuma: entre uma e outra há pausas."""
        if self.tela:
            self.tela.avaliar("""(async () => {
              const fim = performance.now() + 4000;
              let quieta = performance.now();
              while (performance.now() < fim && performance.now() - quieta < 400) {
                await new Promise((ok) => setTimeout(ok, 50));
                if (document.getAnimations().some((a) => a.playState === 'running')) quieta = performance.now();
              }
            })()""")

    def lugar(self, site):
        """Onde a página está na tela: x, y, largura e altura. Ela some por um instante enquanto a interface abre
        ou fecha algo."""
        canto = esperar(lambda: self.canto(site), 4)
        if not canto:
            raise Reprovou("não dá para saber onde a página está na tela")
        return *canto, *site.avaliar("[innerWidth * devicePixelRatio, innerHeight * devicePixelRatio]")

    def barra(self):
        """Quanto está à vista da barra mais escondida e da mais visível, de 0 a 1. Dividida, são duas."""
        return self.tela.avaliar("""((quais) => {
          const vistas = [...document.querySelectorAll(quais)].map(({ firstElementChild: e }) => {
            const r = e.getBoundingClientRect();
            return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height * getComputedStyle(e).opacity;
          });
          return [Math.min(...vistas), Math.max(...vistas)];
        })(""" + json.dumps(a_vista("[data-barra]")) + ")")

    def barra_some(self, prazo=4):
        return bool(esperar(lambda: self.barra()[1] < 0.02, prazo))

    def barra_volta(self, prazo=6):
        return bool(esperar(lambda: self.barra()[0] > 0.98, prazo))

    def fotografar(self, nome):
        self.parada()
        self.capturar(self.saida / f"{nome}.png")

    def menu(self, chave):
        """Abre o menu e toca em um item dele."""
        self.tocar("button", "barra.menu")
        self.tocar("menuitem", chave)

    def ler_idioma(self):
        """O idioma em que a tela está mesmo, com a mesma reserva que a interface usa."""
        na_tela = self.tela.avaliar("document.documentElement.lang")
        self.idioma = next((i for i in (na_tela, "en", "pt-BR") if (IDIOMAS / f"{i}.json").exists()), "pt-BR")
        return self.idioma

    def responder(self, pedido, sim):
        """Toca no botão da pergunta que está na tela."""
        nome = {
            "externo": ("pedido.abrir", "geral.cancelar"),
            "sairDaPagina": ("pedido.sair_sim", "pedido.sair_nao"),
            "aviso": ("geral.ok", "geral.ok"), "confirma": ("geral.ok", "geral.cancelar"), "pergunta": ("geral.ok", "geral.cancelar"),
        }.get(pedido["especie"], ("pedido.permitir", "pedido.negar"))[0 if sim else 1]
        self.achar("button", nome)
        # A interface ignora um sim nos primeiros instantes, contra site que apressa o dedo.
        time.sleep(0.7 if sim else 0)
        self.tocar("button", nome)

    def esperar_desenho(self, comeco):
        """Espera a barra ficar pronta para digitar: 40 quadros seguidos sem parar.

        O emulador não tem placa de vídeo: na primeira vez que desenha algo, o processador monta cada peça,
        e o app leva segundos nisso. Uma tecla que chega no meio faz o Android dizer que ele travou.

        O tempo conta desde `comeco`, quando o roteiro foi tocar na barra: a parada pode vir antes de ela aceitar
        o cursor, e quem contasse só a partir daí não a veria."""
        parou = self.tela.avaliar("""new Promise((ok) => {
          let antes = performance.now(), seguidos = 0
          const fim = setTimeout(() => ok(false), 20000)
          requestAnimationFrame(function quadro() {
            const agora = performance.now()
            seguidos = agora - antes < 150 ? seguidos + 1 : 0
            antes = agora
            if (seguidos < 40) return requestAnimationFrame(quadro)
            clearTimeout(fim)
            ok(true)
          })
        })""", 30)
        levou = time.monotonic() - comeco
        self.desenhou = max(self.desenhou, levou)
        if not parou:
            raise Reprovou(f"em {levou:.1f} s, a barra de endereço não ficou pronta para digitar: ela não para de travar")
        if self.TETO_DA_BARRA and levou > self.TETO_DA_BARRA:
            raise Reprovou(f"a barra de endereço levou {levou:.1f} s até estar pronta para digitar, e o teto é {self.TETO_DA_BARRA} s")

    def digitar_endereco(self, endereco):
        """Pela barra, com o teclado, como a pessoa."""
        comeco = time.monotonic()
        self.tocar("textbox", "endereco.nome")
        # Onde há teto, é ele que julga a demora, com o tempo certo na mensagem.
        if not esperar(lambda: self.tela.avaliar("document.hasFocus() && document.activeElement?.tagName === 'INPUT'"), self.TETO_DA_BARRA or 5):
            raise Reprovou("o toque na barra não pôs o cursor nela")
        self.esperar_desenho(comeco)
        self.digitar(endereco)
        if not esperar(lambda: self.tela.avaliar("document.activeElement?.value") == endereco, 8):
            raise Reprovou(f"digitei {endereco}, e na barra ficou {self.tela.avaliar('document.activeElement?.value')}")
        self.digitar("\n")


class Site:
    """Uma página aberta. Continua a mesma conversa quando ela navega."""

    def __init__(self, qoto, aba, alvo):
        self.qoto, self.aba, self.alvo = qoto, aba, alvo
        self.sessao = qoto._sessao(alvo)
        qoto._sites[alvo] = self.sessao

    def avaliar(self, js, prazo=15):
        return self.sessao.avaliar(js, prazo)

    def vale(self, js):
        """Verdadeiro ou falso, mesmo com a página trocando de endereço no meio."""
        try:
            return self.sessao.avaliar(js, 5)
        except (ErroNaPagina, Desligou):
            return None

    def esperar(self, js, prazo=10):
        return esperar(lambda: self.vale(js), prazo)

    def pronta(self, prazo):
        """A inspeção já diz o endereço novo com a aba ainda no documento vazio de antes dele."""
        return self.esperar("location.href !== 'about:blank' && document.readyState === 'complete' && !!document.body", prazo)

    def tocar(self, seletor="#alvo"):
        """Toque de verdade. Só volta quando a página sentiu, porque a interface pode estar por cima
        por um instante, enquanto abre ou fecha algo."""
        self.avaliar("""if (!window.__toques) { window.__toques = { n: 0 };
          addEventListener('pointerdown', () => window.__toques.n++, true); }""")
        antes = self.avaliar("window.__toques.n")
        for _ in range(4):
            x, y, escala = self.avaliar(f"""(() => {{
              const e = document.querySelector({json.dumps(seletor)});
              e.scrollIntoView({{ block: 'center' }});
              const r = e.getBoundingClientRect(), v = visualViewport;
              return [r.x + r.width / 2 - v.offsetLeft, r.y + r.height / 2 - v.offsetTop, devicePixelRatio * v.scale];
            }})()""")
            lugar = self.qoto.lugar(self)
            self.qoto.clicar(lugar[0] + x * escala, lugar[1] + y * escala)
            # Se o toque trocou a página, a conta sumiu com ela, e isso também é ter sentido.
            if esperar(lambda: self.vale("window.__toques?.n ?? -1") not in (antes, None), 1.5):
                return
        raise Reprovou(f"a página não sentiu o toque em {seletor}")

    def parou(self, prazo=10):
        """Espera a rolagem terminar, com o embalo, e diz em que altura a página ficou."""
        return self.avaliar(f"""new Promise((ok) => {{
          let y = scrollY, quieta = performance.now();
          const fim = quieta + {prazo * 1000};
          (function olhar() {{
            const agora = performance.now();
            if (scrollY !== y) [y, quieta] = [scrollY, agora];
            if (agora - quieta > 400 || agora > fim) return ok(scrollY);
            setTimeout(olhar, 30);
          }})();
        }})""", prazo + 10)

    def ir(self, url, prazo=15):
        """Navega pelo comando do app e espera a página nova."""
        self.avaliar("window.__velha = true")
        self.qoto.pagina("navegar", aba=self.aba, url=url)
        return self.esperar("!window.__velha && document.readyState === 'complete' && !!document.body", prazo)
