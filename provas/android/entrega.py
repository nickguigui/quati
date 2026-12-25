"""O APK como ele chega à pessoa, em um Android igual ao das lojas.

Nas outras rodadas, o Android é uma versão de teste, que abre a inspeção de qualquer app. Aqui não:
se o Quati aceitar inspeção, a culpa é dele. Por isso, daqui para baixo, só dá para olhar a tela.
"""

import os
import re
import subprocess
from pathlib import Path

from comum.relatorio import NaoDeu, controle, exigir
from comum.servidor import A

from . import aparelho
from .aparelho import adb, arvore, esperar, na_frente, no_da_tela, shell, tecla, tocar_na_tela
from .quati import APP
from .roteiro import prova

E = "entrega"


def instalar(apk):
    """Assinaturas diferentes: um não entra por cima do outro."""
    adb("uninstall", APP)
    saida = adb("install", str(apk), prazo=240)
    exigir("Success" in saida, f"não instalou: {saida.strip()[-200:]}")


def soquetes():
    return re.findall(r"@(\S*devtools_remote\S*)", shell("cat /proc/net/unix"))


@prova(E, "APK sem marca de depuração")
def marca(q):
    ferramentas = sorted(Path(os.environ["ANDROID_HOME"], "build-tools").iterdir())
    if not ferramentas:
        raise NaoDeu("sem as ferramentas do Android")

    def ler(apk):
        return subprocess.run([ferramentas[-1] / "aapt2", "dump", "badging", str(apk)], capture_output=True, text=True).stdout
    controle("application-debuggable" in ler(q.depuracao), "nem o APK de depuração tem a marca")
    texto = ler(q.apk)
    exigir(f"package: name='{APP}'" in texto, "não li o APK de entrega")
    exigir("application-debuggable" not in texto, "o APK de entrega saiu aberto para depuração")
    return re.search(r"versionCode='\d+' versionName='[^']*'", texto)[0]


@prova(E, "APK de entrega não aceita inspeção")
def inspecao(q):
    tipo = shell("getprop ro.build.type").strip()
    controle(tipo == "user", f"este Android é de teste ({tipo}) e abre a inspeção de qualquer app")

    def abrir(apk):
        instalar(apk)
        q.lancar()
        pid = esperar(q.processo, 15)
        exigir(pid, "o app não abriu")
        # A interface na tela prova que o motor já ligou. Antes disso, não haver soquete não diria nada.
        exigir(esperar(lambda: APP in (x := arvore()) and "WebView" in x, 40), "a interface não apareceu")
        return [s for s in soquetes() if pid in s]
    controle(abrir(q.depuracao), "nem o APK de depuração abre a inspeção, então a busca não vale")
    abertos = abrir(q.apk)
    exigir(not abertos, f"aceita inspeção em {abertos}")
    return "o de depuração abre, o de entrega não"


@prova(E, "O APK de entrega abre um site")
def fumaca(q):
    """Pela tela, como a pessoa, no arquivo que ela vai baixar."""
    q.idioma = "en" if (Path(__file__).resolve().parents[2] / "idiomas" / "en.json").exists() else "pt-BR"
    exigir(tocar_na_tela(q.texto("primeira.pular"), prazo=30), "a primeira abertura não apareceu")
    exigir(esperar(lambda: no_da_tela(arvore(), q.texto("primeira.busca")), 10), "Pular não foi para o segundo passo")
    tocar_na_tela(q.texto("primeira.pular"))
    exigir(tocar_na_tela(q.texto("primeira.comecar")), "o último passo não apareceu")
    exigir(esperar(lambda: no_da_tela(arvore(), q.texto("barra.menu")), 10), "a tela inicial não apareceu")
    aparelho.capturar(q.saida / "inicio.png")
    s = q.servidor_de_provas
    inicio = len(s.pedidos)
    exigir(tocar_na_tela(q.texto("endereco.nome")), "não achei a barra de endereço")
    exigir(esperar(lambda: "mInputShown=true" in shell("dumpsys input_method"), 10), "o teclado não abriu")
    shell(f"input text '{A}/nada.html?de=entrega'")
    tecla("ENTER")
    exigir(s.chegou(lambda p: p["dados"].get("de") == "entrega", 20, inicio), "o site não abriu")
    exigir(esperar(lambda: "PÁGINA BOA" in arvore(), 15), "o site abriu, mas não aparece")
    aparelho.capturar(q.saida / "site.png")
    exigir(na_frente().startswith(APP) and not aparelho.travadas(APP), "o app fechou ou travou")
    return "primeira abertura, barra e site na tela"
