"""O app no emulador.

No emulador `google_apis`, que é uma versão de teste do Android, o Chromium aceita inspeção de
qualquer app. Por isso as provas rodam no mesmo APK que é entregue.
"""

import contextlib
import json
import time

from comum.inspecao import Desligou, Sessao, alvos
from comum.qoto import App, SemAparelho, esperar
from comum.relatorio import Reprovou, controle, exigir

from . import aparelho
from .aparelho import adb, raiz, shell

APP = "app.prova.fase1"
TELA = f"{APP}/.MainActivity"
PORTA = 9222

# Trocar os botões de navegação muda recursos do sistema: é o caso em que o Android refaz a tela mesmo com
# tudo tratado pelo app.
NAVEGACAO = "cmd overlay enable-exclusive --category com.android.internal.systemui.navbar."
BOTOES, GESTOS = NAVEGACAO + "threebutton", NAVEGACAO + "gestural"


class Qoto(App):
    DADOS = f"/data/user/0/{APP}"
    PERDE_LATIN1 = True
    # Vale só para o emulador, que não tem placa de vídeo e desenha tudo no processador: não diz nada sobre um
    # celular. No Android 14, o mais lento, a barra levou 4,3 s na rodada 7, pelo registro do sistema. Nas rodadas
    # 5 e 6, o app ficou parado por 6,4 e 5,1 s depois do toque, e os 40 quadros são mais 0,7 s. A folga é de 40%
    # sobre a pior, 7,1 s.
    TETO_DA_BARRA = 10
    FORMAS, ESTREITA, TECLADO = ("em pé", "deitado"), "em pé", True
    GUARDAR = ("ir para a tela inicial do aparelho", "o Android pedir a memória de volta")
    pid = ""
    #: Como a pessoa deixou a rotação, enquanto uma prova mexe nela.
    rotacao = None

    def processo(self):
        return shell(f"pidof {APP}").strip().split(" ")[0]

    def lancar(self, *mais):
        """`-W` espera a primeira tela aparecer. Com o app já aberto ele pode nunca responder."""
        espera = "" if self.processo() else "-W "
        return shell(f"am start {espera}-n {TELA} " + " ".join(mais))

    def matar(self):
        self.soltar()
        shell(f"am force-stop {APP}")
        esperar(lambda: not self.processo(), 5)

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
        self.entrar(prazo)

    def _alvos(self):
        try:
            return [a for a in alvos(PORTA) if a.get("type") == "page"]
        except Desligou:
            return []

    def _sessao(self, alvo):
        return Sessao(f"ws://127.0.0.1:{PORTA}/devtools/page/{alvo}")

    def canto(self, site):
        """O próprio motor diz, no Android."""
        alvo = next((a for a in self._alvos() if a["id"] == site.alvo), None)
        if alvo and alvo.get("description"):
            onde = json.loads(alvo["description"])
            return onde["screenX"], onde["screenY"]
        return None

    def clicar(self, x, y):
        aparelho.tocar(x, y)

    def rolar(self, site, sentido, ms=300):
        """O dedo arrasta a página pelo meio dela e solta com embalo. Para ela descer, o dedo sobe."""
        x, y, largura, altura = self.lugar(site)
        de, ate = (0.75, 0.3) if sentido == "baixo" else (0.3, 0.75)
        meio = round(x + largura / 2)
        shell(f"input swipe {meio} {round(y + altura * de)} {meio} {round(y + altura * ate)} {ms}")

    def digitar(self, texto):
        if texto == "\n":
            return aparelho.confirmar(self.observacoes)
        antes, de, ate = self.tela.avaliar("(({ value, selectionStart, selectionEnd }) => [value, selectionStart, selectionEnd])(document.activeElement)")
        aparelho.digitar(texto, antes[:de] + texto + antes[ate:],
                         lambda: self.tela.avaliar("document.activeElement?.value ?? null"), self.observacoes)

    def dar_forma(self, forma):
        """O próprio Android gira a tela. `None` devolve a rotação como estava."""
        if forma is None:
            if self.rotacao:
                shell("; ".join(f"settings put system {nome} {valor}" for nome, valor in self.rotacao.items()))
                self.rotacao = None
            return
        if not self.rotacao:
            lidas = {nome: shell(f"settings get system {nome}").strip() for nome in ("accelerometer_rotation", "user_rotation")}
            self.rotacao = {nome: valor if valor.isdigit() else "0" for nome, valor in lidas.items()}
        shell(f"settings put system accelerometer_rotation 0; settings put system user_rotation {int(forma == 'deitado')}")
        quer = json.dumps(forma == "deitado")
        exigir(esperar(lambda: self.tela.avaliar(f"(innerWidth > innerHeight) === {quer}"), 10), f"a tela não ficou {forma}")

    def tema_do_aparelho(self, escuro=False):
        """Sem dizer qual, devolve o que toda prova encontra."""
        shell(f"cmd uimode night {'yes' if escuro else 'no'}")

    def escolher_arquivo(self, nome, _):
        exigir(esperar(lambda: "documentsui" in aparelho.na_frente().lower(), 10), f"o seletor do Android não abriu: {aparelho.na_frente()}")
        if not aparelho.tocar_na_tela(texto=nome):
            self.capturar(self.saida / "seletor.png")
            raise Reprovou(f"“{nome}” não aparece no seletor do Android")
        exigir(esperar(self.na_frente, 10), "escolher o arquivo não voltou ao app")

    def cores_na_tela(self, pontos):
        largura, cru = aparelho.imagem_crua()
        return [tuple(cru[i:i + 3]) for i in ((round(y) * largura + round(x)) * 4 for x, y in pontos)]

    def guardar(self, como):
        aparelho.tecla("HOME")
        exigir(esperar(lambda: not self.na_frente(), 8), f"o app não foi para trás: na frente está {aparelho.na_frente()}")
        if como == self.GUARDAR[1]:
            # É quando o motor devolve a placa de vídeo.
            saida = shell(f"am send-trim-memory {APP} COMPLETE").strip()
            if saida:
                self.observacoes.append(f"ao pedir a memória, o Android disse: {saida[:120]}")

    def trazer_de_volta(self):
        self.lancar()
        if not esperar(self.na_frente, 8):
            # Um app que ainda estava abrindo tomou a vez de novo.
            shell(f"am force-stop {aparelho.na_frente().split('/')[0]}")
            self.lancar()
            exigir(esperar(self.na_frente, 10), f"não consegui voltar ao app; na frente está {aparelho.na_frente()}")

    @contextlib.contextmanager
    def tela_refeita(self):
        """O Android joga fora a tela do app e faz outra, com o app aberto. No fim, desfaz a troca, e refaz de novo."""
        def refazer(comando):
            shell(comando)
            time.sleep(1.5)
            self.conectar()
        pid = self.processo()
        # A interface nova não tem a nossa marca.
        self.tela.avaliar("window.__velha = true")
        try:
            refazer(BOTOES)
            exigir(self.processo() == pid, "o app fechou quando o Android foi refazer a tela")
            controle(not self.tela.avaliar("window.__velha === true"), "o Android não refez a tela")
            yield
        except BaseException:
            shell(GESTOS)
            raise
        refazer(GESTOS)

    def abrir_com(self, endereco, *mais, tipo=None):
        """O que outro app faz em "Abrir com"."""
        return shell(f"am start -a android.intent.action.VIEW -t {tipo or self.arquivos.tipo(endereco)} -d '{endereco}' "
                     f"--grant-read-uri-permission -n {TELA} " + " ".join(mais))

    def soma(self, nome):
        return aparelho.soma(nome)

    def em_downloads(self):
        return aparelho.em_downloads()

    def nos_dados(self, *nomes):
        """Arquivos com estes nomes em qualquer pasta do app."""
        return raiz(f"find {self.DADOS} " + " -o ".join(f"-name '{n}'" for n in nomes)).split()

    def com_a_palavra(self, palavra):
        """Arquivos do app em que ela aparece."""
        return raiz(f"grep -rl {palavra} {self.DADOS} 2>/dev/null | head -5").splitlines()

    def perfis(self):
        """As pastas em que o motor guarda os dados de cada perfil."""
        return set(raiz(f"ls -d {self.DADOS}/app_webview*/*rofile* {self.DADOS}/app_webview*/Default "
                        f"{self.DADOS}/cache/WebView/*rofile* 2>/dev/null").splitlines())

    def desobstruir(self):
        """A tela inicial do emulador às vezes trava ainda enquanto ele liga, antes de o roteiro poder
        desligar esses avisos. Um aviso sobre o app fica: ele é defeito, e tem de aparecer."""
        def de_outros():
            avisos = aparelho.avisos_por_cima()
            return [] if any(a.startswith(APP) for a in avisos) else avisos

        avisos = de_outros()
        if not avisos:
            return
        print(f"fechando o aviso do Android sobre {avisos}", flush=True)
        aparelho.tocar_na_tela(codigo="aerr_close")
        if esperar(lambda: not de_outros(), 5, 0.3):
            return
        for programa in de_outros():
            shell(f"am force-stop {programa.split(':')[0]}")
        if not esperar(lambda: not de_outros(), 5, 0.3):
            raise SemAparelho(f"o aviso do Android sobre {de_outros()} não sai da frente do app")

    def sobre_a_anonima(self):
        linhas = [l for l in adb("logcat", "-d", "-s", "Paginas:I").splitlines() if "anônima:" in l]
        return f" ({linhas[-1].split('anônima:')[1].strip()})" if linhas else ""

    def apagar_baixado(self, nome):
        shell(f"rm -f {aparelho.PASTA}/{nome}")

    # ------------------------------------------------------------ para o roteiro

    def parada(self):
        """E a tela do Android também: a página e a barra do sistema mudam um pouco depois."""
        super().parada()
        self.android_parado()

    def android_parado(self):
        antes = None
        for _ in range(6):
            agora = shell("screencap | md5sum")
            if agora == antes:
                break
            antes = agora

    def recuar(self):
        aparelho.tecla("BACK")

    def na_tela(self, texto):
        """O que a pessoa vê, segundo o Android. Sem resposta dele, não dá para dizer que não está."""
        visto = aparelho.arvore()
        if not visto:
            raise SemAparelho("o Android não descreveu a tela")
        return texto in visto

    def na_frente(self):
        return aparelho.na_frente().startswith(APP)

    def fora(self):
        """O outro app que está na frente, se for outro."""
        quem = aparelho.na_frente()
        return None if quem.startswith(APP) else quem

    def capturar(self, arquivo):
        aparelho.capturar(arquivo)

    def quedas(self):
        return aparelho.quedas(APP) + aparelho.travadas(APP)

    def situacao(self):
        return {"na_frente": aparelho.na_frente(), "processo": self.processo(), "quedas": self.quedas(),
                "tela": aparelho.arvore()[:60000]}

    def do_zero(self):
        shell("cmd uimode night no")
        super().do_zero()

    def registros(self, pasta):
        (pasta / "logcat.txt").write_text(adb("logcat", "-d", "-b", "main,system,crash,events", prazo=120), encoding="utf-8")
        (pasta / "fechamentos.txt").write_text(shell(f"dumpsys activity exit-info {APP}"), encoding="utf-8")
