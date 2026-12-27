#!/usr/bin/env python3
"""Roda as provas do app em um aparelho Android ligado ao `adb`.

Uso: rodar.py PARTE APK PASTA_DE_SAIDA [--depuracao APK] [--so TRECHO_DO_NOME]

As partes estão em `obrigatorias.json`. Sai com erro se uma prova reprovar, ou se uma obrigatória não
rodar. O resumo e as capturas são gravados a cada passo, então existem mesmo se o roteiro parar.
"""

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from android import aparelho, aparencia, barra, entrega, motor_antigo, seguranca, uso  # noqa: E402, F401
from android.aparelho import adb, shell  # noqa: E402
from android.qoto import APP, Qoto  # noqa: E402
from android.arquivos import Arquivos  # noqa: E402
import comum.aparencia  # noqa: E402, F401
import comum.seguranca  # noqa: E402, F401
import comum.uso  # noqa: E402, F401
import comum.vidro  # noqa: E402, F401
from comum.qoto import esperar  # noqa: E402
from comum.relatorio import Relatorio  # noqa: E402
from comum.rodada import conferir_lista, rodada  # noqa: E402
from comum.roteiro import PROVAS  # noqa: E402
from comum.servidor import A, PORTA, PORTA_RUIM, Servidor  # noqa: E402


def preparar():
    adb("wait-for-device", prazo=300)
    for porta in (PORTA, PORTA_RUIM):
        adb("reverse", f"tcp:{porta}", f"tcp:{porta}")
    for ajuste in (
        "global hide_error_dialogs 1",  # a tela inicial do emulador trava às vezes, e o aviso cobriria o app
        "secure immersive_mode_confirmations confirmed",
        "secure show_ime_with_hard_keyboard 1",
        "system screen_off_timeout 1800000",
    ):
        shell("settings put " + ajuste)
    shell("input keyevent WAKEUP; wm dismiss-keyguard")
    adb("logcat", "-G", "16M")
    adb("logcat", "-c")


def acalmar(prazo=90):
    """O Android diz que ligou e ainda trabalha muito por um tempo. Espera três medidas calmas seguidas."""
    comeco, usos = time.monotonic(), []
    if aparelho.ocupacao() is None:
        return "não deu para medir se está ocupado"

    def calma():
        usos.append(aparelho.ocupacao() or 0)
        return len(usos) > 2 and max(usos[-3:]) < 0.5
    calmo = esperar(calma, prazo, 0)
    levou = f"{time.monotonic() - comeco:.0f} s"
    return f"calmo depois de {levou}" if calmo else f"ainda ocupado depois de {levou}, com {usos[-1]:.0%} do processador"


def instalar(apk):
    adb("uninstall", APP)
    # Sem `-g`: as permissões do Android precisam nascer negadas, como para a pessoa.
    saida = adb("install", str(apk), prazo=240)
    if "Success" not in saida:
        raise SystemExit(f"não instalou: {saida.strip()[-300:]}")


def main():
    leitor = argparse.ArgumentParser()
    leitor.add_argument("parte", choices=sorted(set(PROVAS) - {"windows"}))
    leitor.add_argument("apk", type=Path)
    leitor.add_argument("saida", type=Path)
    leitor.add_argument("--depuracao", type=Path)
    leitor.add_argument("--so")
    a = leitor.parse_args()

    relatorio = Relatorio(a.parte, a.saida)
    conferir_lista(relatorio, PROVAS[a.parte])
    q = Qoto(A)
    q.servidor_de_provas, q.saida, q.arquivos = Servidor(a.saida), a.saida, Arquivos(a.saida)
    q.apk, q.depuracao = a.apk, a.depuracao
    if a.parte == "android-14":
        q.sem_abas = "motor_antigo"
    # Sem inspeção, o roteiro não tem como arrumar o app: a parte de entrega faz isso dentro das provas.
    dirigido = a.parte != "entrega"

    def comecar():
        preparar()
        relatorio.info = {"emulador": acalmar()}
        q.desobstruir()
        if not dirigido:
            return
        instalar(a.apk)
        aparelho.limpar_downloads()
        q.abrir_app()
        i = q.pagina("informacoes")
        relatorio.info |= {"sistema": i["sistema"], "motor": i["motor"], "primeira tela": f"{q.demora:.1f} s"}
        if a.parte != "android-16-uso" or a.so:
            q.do_zero()

    sys.exit(0 if rodada(q, relatorio, PROVAS[a.parte], comecar, a.so, limpo=dirigido) else 1)


if __name__ == "__main__":
    main()
