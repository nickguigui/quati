"""O app no Windows, instalado pelo instalador que a pessoa baixa.

A inspeção liga por uma política deste computador, que o roteiro escreve e tira: no app não há porta
nenhuma. A interface e os sites são conjuntos de processos separados, então cada um tem a sua porta,
que o motor escolhe e escreve na pasta dele.
"""

import contextlib
import hashlib
import json
import os
import shutil
import subprocess
import time
from pathlib import Path

from comum.inspecao import Desligou, ErroNaPagina, Sessao, alvos
from comum.qoto import App, SemAparelho, esperar
from comum.relatorio import exigir

from . import maquina

APP = "app.prova.fase1"
PASTA = Path(os.environ["LOCALAPPDATA"]) / APP
BANCO = Path(os.environ["APPDATA"]) / APP
DOWNLOADS = Path(os.environ["USERPROFILE"]) / "Downloads"
DESINSTALAR = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Qoto Teste"
INSPECAO = "--remote-debugging-port=0 --use-fake-device-for-media-stream"


class Qoto(App):
    DADOS, DOWNLOADS = str(PASTA), DOWNLOADS
    #: O WebView2 põe `chrome.webview` em toda página. Falar por ali não chega a ninguém.
    HOSTIL = {"chrome.webview": r"^(falhou|bloqueado|enviou)"}
    SEM_CHAVE = ("vibracao", "barra_some")
    SOLTA_ANONIMA = 20
    GRAVA_ANONIMA = 0
    BAIXA_COM_OUTRO_PEDIDO = False
    PROIBIDO_FICA = True
    FORMAS, ESTREITA = ("janela larga", "janela estreita"), "janela estreita"
    GUARDAR = ("minimizar",)

    def __init__(self, servidor, instalador):
        super().__init__(servidor)
        self.instalador = Path(instalador).resolve()
        self.programa = None
        self.aberto = None
        #: Onde a janela apareceu, antes de o roteiro mexer nela.
        self.ao_abrir = None
        #: A cor do Windows antes de uma prova mexer nela.
        self.claro_antes = None
        self._mudas = {}
        self._porta_de = {}

    # ------------------------------------------------------------------- instalador

    def instalar(self, *opcoes):
        """Sem perguntas, e do mesmo arquivo que a pessoa baixa."""
        r = subprocess.run([str(self.instalador), "/S", *opcoes], timeout=300)
        pasta = Path(maquina.ler_registro(DESINSTALAR, "InstallLocation", "").strip('"'))
        self.programa = pasta / maquina.ler_registro(DESINSTALAR, "MainBinaryName", "nenhum")
        if r.returncode or not self.programa.is_file():
            raise SemAparelho(f"não instalou: saiu com {r.returncode}, e não há {self.programa}")

    def desinstalar(self):
        """Ele se copia para outra pasta e volta logo. Quem chama espera o programa sumir."""
        subprocess.run([str(self.programa.parent / "uninstall.exe"), "/S"], timeout=120)

    def ligar_inspecao(self):
        maquina.argumentos_do_motor(self.programa.name, INSPECAO)

    def desligar_inspecao(self):
        maquina.argumentos_do_motor(self.programa.name, None)

    # --------------------------------------------------------------- abrir e fechar

    def processo(self):
        return self.aberto.pid if self.aberto and self.aberto.poll() is None else ""

    def abrir_outro(self, *mais, pasta=None):
        """Mais um, sem olhar se já há um aberto. `pasta` é de onde ele é chamado."""
        return subprocess.Popen([str(self.programa), *map(str, mais)], cwd=pasta or self.programa.parent)

    def esquecer_portas(self):
        for antiga in self._portas_escritas():
            with contextlib.suppress(OSError):  # um motor que ainda fecha pode estar com ela
                antiga.unlink()

    def lancar(self, *mais):
        self.esquecer_portas()
        self.ao_abrir = None
        self.aberto = self.abrir_outro(*mais)

    def matar(self):
        """Sem aviso, como uma queda. Os processos do motor vão junto, e um segundo Qoto que tenha
        ficado aberto também, senão ele receberia tudo no lugar do próximo."""
        self.soltar()
        if self.programa:
            maquina.matar_todos(self.programa.name)
        if self.aberto:
            self.aberto.wait(20)
        self.esperar_motor()

    def fechar_pela_janela(self):
        self.soltar()
        maquina.fechar_janela(self.janela())
        self.aberto.wait(20)
        self.esperar_motor()

    def esperar_motor(self):
        """O motor termina um pouco depois do app. Abrir antes disso pegaria o velho."""
        esperar(lambda: not self.motores(), 20, 0.5)

    def motores(self):
        """Os processos do WebView2 que servem a este app."""
        return {n: p for n, p in maquina.processos().items() if p["nome"] == "msedgewebview2.exe" and APP in p["linha"]}

    def conectar(self, prazo=60):
        self.soltar()
        if not esperar(self._portas_escritas, prazo, 0.3):
            raise Desligou("o motor não abriu a porta de inspeção, e " + ("recebeu" if self.inspecao_pedida() else "nem recebeu") + " o pedido")
        self.entrar(prazo)
        if not esperar(self.janela, 10):
            raise Desligou("a janela não apareceu")
        self.ao_abrir = self.ao_abrir or maquina.retangulo(self.janela())
        maquina.acomodar(self.janela(), 1100, 760)
        maquina.levantar(self.janela())

    # -------------------------------------------------------------------- inspeção

    def inspecao_pedida(self):
        return any("--remote-debugging-port" in p["linha"] for p in self.motores().values())

    @staticmethod
    def _portas_escritas():
        nome = "EBWebView/DevToolsActivePort"
        return [p for p in [PASTA / nome, PASTA / "sites" / nome, *PASTA.glob(f"temporario/*/*-anonima/{nome}")] if p.exists()]

    def _alvos(self):
        todos = []
        for arquivo in self._portas_escritas():
            try:
                porta, quando = int(arquivo.read_text().split()[0]), arquivo.stat().st_mtime
            except (OSError, ValueError, IndexError):
                continue  # o motor está escrevendo agora
            # O arquivo fica quando o motor fecha, e o Windows demora para dizer que não há ninguém.
            if self._mudas.get(arquivo) == (porta, quando):
                continue
            try:
                paginas = [a for a in alvos(porta) if a.get("type") == "page"]
            except Desligou:
                self._mudas[arquivo] = (porta, quando)
                continue
            self._porta_de.update({a["id"]: porta for a in paginas})
            todos += paginas
        return todos

    def _sessao(self, alvo):
        return Sessao(f"ws://127.0.0.1:{self._porta_de[alvo]}/devtools/page/{alvo}")

    # ------------------------------------------------------------------------ tela

    def janela(self):
        pid = self.processo()
        return next((j for j in maquina.janelas(pid) if maquina.conteudo(j)[2] > 300), None) if pid else None

    def canto_da_interface(self):
        maquina.levantar(self.janela())
        return maquina.conteudo(self.janela())[:2]

    def pagina_na_tela(self):
        """Onde está o site da frente. A interface ocupa a janela inteira, e ele, só o meio."""
        janela = self.janela()
        inteira = maquina.conteudo(janela)[3]
        for filha in maquina.filhas(janela):
            x, y, direita, baixo = maquina.retangulo(filha)
            if maquina.classe(filha) == "WRY_WEBVIEW" and maquina.user32.IsWindowVisible(filha) and 0 < baixo - y < inteira:
                return x, y, direita, baixo
        return None

    def canto(self, site):
        maquina.levantar(self.janela())
        onde = self.pagina_na_tela()
        return onde and onde[:2]

    def clicar(self, x, y):
        maquina.clicar(x, y)

    def rolar(self, site, sentido):
        """A roda do mouse, com o ponteiro no meio da página. Se a máquina não entregar a roda, a tecla de página."""
        desce, antes = sentido == "baixo", site.avaliar("scrollY")
        x, y, largura, altura = self.lugar(site)
        maquina.girar(x + largura / 2, y + altura / 2, -4 if desce else 4)
        if not site.esperar(f"scrollY !== {antes}", 1.5):
            print("a roda do mouse não moveu a página; foi pela tecla", flush=True)
            maquina.clicar(x + largura / 2, y + altura / 2)
            maquina.tecla(maquina.PAGINA_BAIXO if desce else maquina.PAGINA_CIMA)

    def dar_forma(self, forma):
        largura = 480 if forma == "janela estreita" else 1100
        maquina.acomodar(self.janela(), largura, 760)
        exigir(esperar(lambda: (self.tela.avaliar("innerWidth * devicePixelRatio") < 600) is (largura < 600), 8), f"a janela não mudou para {largura} de largura")

    def tema_do_aparelho(self, escuro=None):
        """A cor dos programas em Configurações do Windows. Sem dizer qual, devolve a que havia."""
        if self.claro_antes is None:
            self.claro_antes = maquina.ler_registro(maquina.TEMA, "AppsUseLightTheme", 1)
        maquina.tema(int(self.claro_antes if escuro is None else not escuro))

    def escolher_arquivo(self, _, endereco):
        exigir(esperar(self.seletor, 15), "o seletor do Windows não abriu")
        time.sleep(1)  # o campo do nome recebe o teclado um pouco depois de a janela aparecer
        maquina.colar(str(endereco))
        maquina.tecla(maquina.ENTER)
        exigir(esperar(lambda: not self.seletor(), 10), f"o seletor do Windows não aceitou {endereco}")

    def cores_na_tela(self, pontos):
        maquina.levantar(self.janela())
        return [maquina.cor(round(x), round(y)) for x, y in pontos]

    def guardar(self, _):
        maquina.minimizar(self.janela())
        exigir(esperar(lambda: maquina.minimizada(self.janela()), 6), "a janela não minimizou")

    def trazer_de_volta(self):
        maquina.restaurar(self.janela())
        exigir(esperar(lambda: not maquina.minimizada(self.janela()) and maquina.levantar(self.janela()), 8), "a janela não voltou de minimizada")

    def seletor(self):
        """A janela do Windows de escolher arquivo, se está aberta."""
        return next((j for j in maquina.janelas(self.processo()) if maquina.classe(j) == "#32770"), None)

    def digitar(self, texto):
        maquina.digitar(texto)

    # -------------------------------------------------------------------- arquivos

    def abrir_com(self, endereco):
        """Com o app fechado, abre. Com ele aberto, é um segundo Qoto, que entrega o arquivo e sai."""
        if not self.processo():
            return self.lancar(endereco)
        return f"o segundo Qoto saiu com {self.abrir_outro(endereco).wait(30)}"

    def soma(self, nome):
        try:
            return hashlib.sha256((DOWNLOADS / nome).read_bytes()).hexdigest()
        except OSError:
            return ""

    def em_downloads(self):
        return sorted(p.name for p in DOWNLOADS.iterdir())

    def nos_dados(self, *nomes):
        return [str(p) for base in {PASTA, BANCO} for nome in nomes for p in base.rglob(nome)]

    def com_a_palavra(self, palavra):
        """Arquivos do app em que ela aparece, na escrita comum ou na do Windows."""
        procuradas, achados = [palavra.encode(), palavra.encode("utf-16-le")], []
        for base in {PASTA, BANCO}:
            for p in base.rglob("*"):
                try:
                    if p.is_file() and any(x in p.read_bytes() for x in procuradas):
                        achados.append(str(p.relative_to(base)))
                except OSError:
                    pass  # o motor está com ele, ou acabou de apagar
        return achados

    def perfis(self):
        """As pastas das abas anônimas. A das comuns é sempre a mesma."""
        return {str(p) for p in PASTA.glob("temporario/*/*-anonima")}

    def apagar_baixado(self, nome):
        (DOWNLOADS / nome).unlink(missing_ok=True)

    # ------------------------------------------------------------ para o roteiro

    def recuar(self):
        maquina.levantar(self.janela())
        maquina.tecla(maquina.ESC)

    def na_tela(self, texto):
        """O site da frente está à mostra e tem este texto. Os escondidos não contam."""
        if not self.pagina_na_tela():
            return False
        ver = f"document.visibilityState === 'visible' && document.body.innerText.includes({json.dumps(texto)})"
        for alvo in self._alvos():
            if "//tauri.localhost" in alvo["url"]:
                continue
            try:
                sessao = self._sessao(alvo["id"])
                try:
                    if sessao.avaliar(ver, 5):
                        return True
                finally:
                    sessao.fechar()
            except (Desligou, ErroNaPagina):
                pass  # fechou ou trocou de página enquanto olhávamos
        return False

    def cor_da_pagina(self):
        """A cor do meio do site da frente. `None` se a interface está no lugar dele."""
        maquina.levantar(self.janela())
        onde = self.pagina_na_tela()
        return onde and maquina.cor((onde[0] + onde[2]) // 2, (onde[1] + onde[3]) // 2)

    def na_frente(self):
        """Aberto, e capaz de voltar para a frente se algo passou por cima."""
        return bool(self.processo() and self.janela() and maquina.levantar(self.janela()))

    def fora(self):
        quem = maquina.dono(maquina.frente())
        return None if quem in (0, self.processo()) else maquina.processos().get(quem, {}).get("nome", "outro programa")

    def capturar(self, arquivo):
        maquina.capturar(arquivo)

    def quedas(self):
        """O Windows anota cada queda e cada trava de programa."""
        texto = maquina.powershell(
            "Get-WinEvent -FilterHashtable @{LogName='Application'; Id=1000,1002; StartTime=(Get-Date).AddMinutes(-40)} -ErrorAction SilentlyContinue | "
            f"Where-Object {{ $_.Message -match '{self.programa.name}' }} | ForEach-Object {{ ($_.Message -split \"`n\")[0] }}")
        return [linha.strip() for linha in texto.splitlines() if linha.strip()]

    def situacao(self):
        return {"processo": self.processo(), "saiu_com": self.aberto and self.aberto.poll(), "quedas": self.quedas(),
                "portas": [str(p.relative_to(PASTA)) for p in self._portas_escritas()],
                "inspeção pedida ao motor": self.inspecao_pedida(), "administrador": maquina.administrador(),
                "motores": [p["linha"][:300] for p in self.motores().values()]}

    def registros(self, pasta):
        for nome in ("sites/EBWebView", "EBWebView"):
            for registro in (PASTA / nome).glob("chrome_debug.log"):
                shutil.copy(registro, pasta / f"motor-{nome.split('/')[0]}.txt")
