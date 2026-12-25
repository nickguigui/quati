"""O app dirigido de fora: a interface, os comandos dela e cada site aberto.

Nada disto está no app. No emulador `google_apis`, que é uma versão de teste do Android, o Chromium
aceita inspeção de qualquer app. Por isso as provas rodam no mesmo APK que é entregue.
"""

import itertools
import json
import re
import time
from pathlib import Path

from comum.inspecao import Desligou, ErroNaPagina, Sessao, alvos
from comum.relatorio import Reprovou

from . import aparelho
from .aparelho import adb, esperar, shell

APP = "app.prova.fase1"
TELA = f"{APP}/.MainActivity"
PORTA = 9222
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


class Recusou(Exception):
    """O app respondeu com um código de erro."""

    def __init__(self, codigo):
        super().__init__(codigo)
        self.codigo = codigo


class Quati:
    def __init__(self, servidor):
        self.servidor = servidor
        self.pid = ""
        self.tela = None
        self.idioma = "pt-BR"
        self._fichas = itertools.count(1)
        self._sites = {}

    # --------------------------------------------------------------- abrir e fechar

    def processo(self):
        return shell(f"pidof {APP}").strip().split(" ")[0]

    def lancar(self, *mais):
        """`-W` espera a primeira tela aparecer."""
        return shell(f"am start -W -n {TELA} " + " ".join(mais))

    def abrir_app(self, *mais):
        self.lancar(*mais)
        self.conectar()

    def matar(self):
        self.soltar()
        shell(f"am force-stop {APP}")
        esperar(lambda: not self.processo(), 5)

    def reabrir(self):
        """Do zero e sem abas guardadas, para uma prova não herdar as da outra."""
        self.fechar_tudo()
        self.recusa("abas_guardar", abas=[])
        self.matar()
        self.abrir_app()

    def soltar(self):
        for s in [self.tela, *self._sites.values()]:
            if s:
                s.fechar()
        self.tela, self._sites = None, {}

    def soquete(self):
        """O ponto de inspeção do app, se o motor abriu um."""
        self.pid = self.processo()
        nome = f"webview_devtools_remote_{self.pid}"
        return nome if self.pid and nome in shell("cat /proc/net/unix") else None

    def conectar(self, prazo=40):
        self.soltar()
        nome = esperar(self.soquete, prazo, 0.3)
        if not nome:
            raise Desligou("o app não abriu, ou o motor dele não aceita inspeção" if self.pid else "o app não abriu")
        adb("forward", f"tcp:{PORTA}", f"localabstract:{nome}")
        alvo = esperar(self._interface, prazo, 0.3)
        if not alvo:
            raise Desligou("a interface não apareceu")
        self.tela = self._sessao(alvo["id"])
        # O canal dos eventos é o que sobra na lista de chamadas depois que os comandos respondem.
        pronta = "document.getElementById('raiz')?.childElementCount > 0 && window.__TAURI_INTERNALS__?.callbacks?.size > 0"
        if not esperar(lambda: self._tentar(pronta), prazo):
            raise Desligou("a interface abriu, mas não montou a tela")
        self.tela.avaliar(DIARIO)

    def _tentar(self, js):
        try:
            return self.tela.avaliar(js, 5)
        except ErroNaPagina:
            return None

    def _alvos(self):
        try:
            return [a for a in alvos(PORTA) if a.get("type") == "page"]
        except Desligou:
            return []

    def _interface(self):
        return next((a for a in self._alvos() if re.match(r"https?://tauri\.localhost", a["url"])), None)

    @staticmethod
    def _sessao(alvo):
        return Sessao(f"ws://127.0.0.1:{PORTA}/devtools/page/{alvo}")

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

    # -------------------------------------------------------------------------- abas

    def abas(self):
        """`(da frente, todas)`, como o motor contou por último."""
        ultimas = self.tela.avaliar("window.__provas.findLast((a) => a.tipo === 'abas') ?? null")
        if ultimas is None:
            # A interface abriu antes de nós. Uma aba em segundo plano faz o motor contar de novo.
            nova = self.pagina("abrir", url=f"{self.servidor}/nada.html?contagem", fundo=True)["aba"]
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
        esperar(lambda: s.vale("document.readyState === 'complete' && !!document.body"), prazo)
        return s

    def local(self, prazo=20, fora=()):
        """A aba de um HTML da pessoa que acabou de abrir."""
        def achar():
            return next((a for a in self._alvos() if ".local.quati.invalid/" in a["url"] and a["id"] not in fora), None)
        alvo = esperar(achar, prazo)
        if not alvo:
            return None
        s = Site(self, 0, alvo["id"])
        esperar(lambda: s.vale("document.readyState === 'complete' && !!document.body"), prazo)
        s.aba = self.abas()[0]
        return s

    def locais(self):
        return [a["id"] for a in self._alvos() if ".local.quati.invalid/" in a["url"]]

    def fechar_tudo(self):
        for aba in self.abas()[1]:
            self.recusa("plugin:paginas|fechar", aba=aba)
        for s in self._sites.values():
            s.fechar()
        self._sites = {}
        esperar(lambda: not self.abas()[1], 5)

    # ------------------------------------------------------------------------- tela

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

    def tocar(self, papel, chave, prazo=8, **dados):
        """Toque de verdade, no meio do controle, depois que ele para de se mexer."""
        self.tocar_nome(papel, self.texto(chave, **dados), prazo)

    def tocar_nome(self, papel, nome, prazo=8):
        no = self.achar_nome(papel, nome, prazo)
        if no is None:
            raise Reprovou(f"não achei na interface: {papel} “{nome}”")
        self.tocar_no(no)

    def tocar_no(self, no):
        antes = agora = None
        for _ in range(30):
            agora = self._meio(no)
            if agora and agora == antes:
                break
            antes = agora
            time.sleep(0.08)
        if not agora:
            raise Reprovou("o controle existe, mas não tem lugar na tela")
        escala = self.tela.avaliar("devicePixelRatio")
        aparelho.tocar(agora[0] * escala, agora[1] * escala)

    def _meio(self, no):
        """Chaves e opções escondem o `input` e quem recebe o toque é o rótulo em volta."""
        try:
            objeto = self.tela.pedir("DOM.resolveNode", backendNodeId=no)["object"]["objectId"]
            r = self.tela.pedir("Runtime.callFunctionOn", objectId=objeto, returnByValue=True, functionDeclaration="""function () {
              const e = this.closest?.('label') ?? this;
              const dentro = (r) => r.top >= 0 && r.bottom <= innerHeight;
              if (!dentro(e.getBoundingClientRect())) e.scrollIntoView({ block: 'center' });
              const r = e.getBoundingClientRect();
              return r.width && r.height ? [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] : null;
            }""")
            return r["result"].get("value")
        except ErroNaPagina:
            return None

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

    def digitar_endereco(self, endereco):
        """Pela barra, com o teclado, como a pessoa."""
        self.tocar("textbox", "endereco.nome")
        if not esperar(lambda: self.tela.avaliar("document.activeElement?.tagName") == "INPUT", 5):
            raise Reprovou("o toque na barra não pôs o cursor nela")
        shell(f"input text '{endereco}'")
        esperar(lambda: self.tela.avaliar("document.activeElement?.value") == endereco, 8)
        aparelho.tecla("ENTER")


class Site:
    """Uma página aberta. Continua a mesma conversa quando ela navega."""

    def __init__(self, quati, aba, alvo):
        self.quati, self.aba, self.alvo = quati, aba, alvo
        self.sessao = quati._sessao(alvo)
        quati._sites[alvo] = self.sessao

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

    def lugar(self):
        """Onde a página está na tela, em pixels, segundo o próprio motor."""
        alvo = next((a for a in self.quati._alvos() if a["id"] == self.alvo), None)
        return json.loads(alvo["description"]) if alvo and alvo.get("description") else None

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
            lugar = self.lugar()
            if not lugar:
                raise Reprovou("o motor não disse onde a página está na tela")
            aparelho.tocar(lugar["screenX"] + x * escala, lugar["screenY"] + y * escala)
            # Se o toque trocou a página, a conta sumiu com ela, e isso também é ter sentido.
            if esperar(lambda: self.vale("window.__toques?.n ?? -1") not in (antes, None), 1.5):
                return
        raise Reprovou(f"a página não sentiu o toque em {seletor}")

    def ir(self, url, prazo=15):
        """Navega pelo comando do app e espera a página nova."""
        self.avaliar("window.__velha = true")
        self.quati.pagina("navegar", aba=self.aba, url=url)
        return self.esperar("!window.__velha && document.readyState === 'complete' && !!document.body", prazo)
