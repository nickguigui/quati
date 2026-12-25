#!/usr/bin/env python3
"""Roda as provas do app em um aparelho Android ligado ao `adb`.

Uso: rodar.py PARTE APK PASTA_DE_SAIDA [--depuracao APK] [--so TRECHO_DO_NOME]

As partes estão em `obrigatorias.json`. Sai com erro se uma prova reprovar, ou se uma obrigatória não
rodar. O resumo e as capturas são gravados a cada passo, então existem mesmo se o roteiro parar.
"""

import argparse
import json
import re
import signal
import sys
import time
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from android import aparelho, entrega, motor_antigo, seguranca, uso  # noqa: E402, F401
from android.aparelho import adb, shell  # noqa: E402
from android.quati import APP, Quati, Recusou  # noqa: E402
from android.roteiro import PROVAS, Arquivos  # noqa: E402
from comum.inspecao import Desligou, ErroNaPagina  # noqa: E402
from comum.relatorio import LISTAS, NaoDeu, Relatorio, Reprovou  # noqa: E402
from comum.servidor import PORTA, PORTA_RUIM, Servidor  # noqa: E402

#: Um emulador preso não pode gastar a tarde toda. O que faltar aparece como obrigatória sem resultado.
LIMITE = 20 * 60
INTEIRO = "O app não fechou nem travou durante as provas"


class Tempo(BaseException):
    """O GitHub mandou parar, ou passou do limite. Não é `Exception` para nenhuma prova engolir."""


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


def instalar(apk):
    adb("uninstall", APP)
    # Sem `-g`: as permissões do Android precisam nascer negadas, como para a pessoa.
    saida = adb("install", str(apk), prazo=240)
    if "Success" not in saida:
        raise SystemExit(f"não instalou: {saida.strip()[-300:]}")


def do_zero(q):
    """Aplicativo aberto, sem a primeira abertura e com tudo ligado."""
    q.matar()
    shell("cmd uimode night no")
    q.abrir_app()
    q.cmd("funcoes_padrao")
    q.cmd("config_mudar", idioma="pt-BR", busca="duckduckgo", modo="navegador", primeiraVez=False)
    q.idioma = "pt-BR"
    q.reabrir()


def rodar(q, relatorio, nome, funcao, opcional):
    comeco = time.monotonic()
    try:
        detalhe, ok = funcao(q), True
    except NaoDeu as e:
        detalhe, ok = str(e), None if opcional else False
    except Reprovou as e:
        detalhe, ok = str(e), False
    except Recusou as e:
        detalhe, ok = f"o app recusou um comando que devia aceitar: {e.codigo}", False
    except (Desligou, ErroNaPagina, aparelho.SemAparelho) as e:
        detalhe, ok = f"a conversa com o app parou: {e}", False
    except Exception as e:  # noqa: BLE001 - erro do roteiro também reprova, e as outras provas seguem
        traceback.print_exc()
        onde = traceback.extract_tb(e.__traceback__)[-1]
        detalhe, ok = f"erro do roteiro: {type(e).__name__}: {e} ({Path(onde.filename).name}:{onde.lineno})", False
    relatorio.anotar(nome, ok, detalhe or "", time.monotonic() - comeco)
    if ok is False:
        diagnostico(q, relatorio, nome)
    return ok


def diagnostico(q, relatorio, nome):
    """O que ajuda a entender uma reprovação sem ter o emulador por perto."""
    base = q.saida / ("falha-" + re.sub(r"\W+", "-", nome.lower()).strip("-")[:60])
    try:
        aparelho.capturar(base.with_suffix(".png"))
        dados = {
            "na_frente": aparelho.na_frente(), "processo": q.processo(), "quedas": aparelho.quedas(APP),
            "pedidos_ao_servidor": q.servidor_de_provas.pedidos[-15:],
        }
        if q.tela and q.tela.aberta:
            dados["paginas"] = [{k: a.get(k) for k in ("url", "title", "description")} for a in q._alvos()]
            dados["avisos"] = q.tela.avaliar("window.__provas?.slice(-60) ?? null", 5)
            dados["interface"] = q.tela.avaliar("document.body.innerText.slice(0, 3000)", 5)
        base.with_suffix(".json").write_text(json.dumps(dados, indent=1, ensure_ascii=False), encoding="utf-8")
    except Exception as e:  # noqa: BLE001 - o diagnóstico não pode derrubar o resto
        print(f"diagnóstico incompleto: {e}", flush=True)


def limpar(q, refazer):
    """Uma prova não pode depender do que a anterior deixou."""
    if not refazer:
        try:
            q.fechar_tudo()
            if aparelho.na_frente().startswith(APP):
                return
        except (Desligou, ErroNaPagina, Recusou, aparelho.SemAparelho):
            pass
    for vez in range(2):
        try:
            return do_zero(q)
        except (Desligou, ErroNaPagina, Recusou, aparelho.SemAparelho) as e:
            print(f"não consegui reabrir o app ({vez + 1}): {e}", flush=True)


def parar(*_):
    signal.alarm(0)
    raise Tempo


def main():
    leitor = argparse.ArgumentParser()
    leitor.add_argument("parte", choices=[p for p in LISTAS if p in PROVAS])
    leitor.add_argument("apk", type=Path)
    leitor.add_argument("saida", type=Path)
    leitor.add_argument("--depuracao", type=Path)
    leitor.add_argument("--so")
    a = leitor.parse_args()

    relatorio = Relatorio(a.parte, a.saida)
    provas = PROVAS[a.parte]
    escritas = {nome for nome, _, opcional in provas if not opcional}
    if escritas != set(relatorio.obrigatorias) - {INTEIRO}:
        raise SystemExit(f"obrigatorias.json e as provas não batem: {escritas ^ set(relatorio.obrigatorias)}")

    signal.signal(signal.SIGTERM, parar)
    signal.signal(signal.SIGALRM, parar)
    signal.alarm(LIMITE)
    servidor = Servidor(a.saida)
    q = Quati("http://localhost:8099")
    q.servidor_de_provas, q.saida, q.arquivos = servidor, a.saida, Arquivos(a.saida)
    q.apk, q.depuracao = a.apk, a.depuracao
    de_fora = a.parte == "entrega"
    try:
        preparar()
        if not de_fora:
            instalar(a.apk)
            aparelho.limpar_downloads()
            q.abrir_app()
            i = q.pagina("informacoes")
            relatorio.info = {"sistema": i["sistema"], "motor": i["motor"]}
            if a.parte != "android-16-uso" or a.so:
                do_zero(q)
        for nome, funcao, opcional in provas:
            if a.so and a.so.lower() not in nome.lower():
                continue
            ok = rodar(q, relatorio, nome, funcao, opcional)
            if not de_fora:
                limpar(q, refazer=ok is False)
        if not de_fora:
            caiu = aparelho.quedas(APP) + aparelho.travadas(APP)
            relatorio.anotar(INTEIRO, not caiu, "; ".join(caiu)[:300])
    except Tempo:
        print("parou no meio: o tempo acabou", flush=True)
    except (Desligou, aparelho.SemAparelho, Recusou, ErroNaPagina) as e:
        relatorio.anotar("O roteiro chegou ao fim", False, str(e))
        diagnostico(q, relatorio, "roteiro")
    finally:
        signal.alarm(0)
        passou = True if a.so else relatorio.cobrar()
        try:
            (a.saida / "logcat.txt").write_text(adb("logcat", "-d", "-b", "main,system,crash,events", prazo=120), encoding="utf-8")
            (a.saida / "fechamentos.txt").write_text(shell(f"dumpsys activity exit-info {APP}"), encoding="utf-8")
        except aparelho.SemAparelho as e:
            print(e, flush=True)
        relatorio.gravar()
        for sobra in ("certificado-ruim.pem", "certificado-ruim.pem.chave", "certificado-ruim.pem.cert"):
            (a.saida / sobra).unlink(missing_ok=True)
    sys.exit(0 if passou else 1)


if __name__ == "__main__":
    main()
