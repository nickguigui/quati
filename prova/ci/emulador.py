#!/usr/bin/env python3
"""Roda as provas do app em um emulador Android, com toques de verdade.

Uso: emulador.py APK PASTA_DE_SAIDA
Sai com erro se alguma prova falhar ou se o app fechar sozinho.
"""

import json
import re
import subprocess
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

APP = "app.prova.fase0"
AQUI = Path(__file__).resolve().parent
PAGINAS = AQUI.parent / "paginas-teste" / "paginas-locais"
OBRIGATORIAS = json.loads((AQUI / "obrigatorias.json").read_text(encoding="utf-8"))["android"]
SELETORES = r"documentsui|photopicker|providers\.media|photos|gallery|Resolver|Chooser"

apk, saida = Path(sys.argv[1]), Path(sys.argv[2])
saida.mkdir(parents=True, exist_ok=True)
inicio = time.time()
resultados = []


class Parou(Exception):
    """O roteiro não consegue seguir."""


def adb(*args, texto=True, prazo=60):
    r = subprocess.run(["adb", *args], capture_output=True, timeout=prazo)
    return r.stdout.decode("utf-8", "replace") if texto else r.stdout


def anotar(nome, ok, detalhe=""):
    resultados.append({"nome": nome, "ok": ok, "detalhe": detalhe})
    marca = {True: "PASSOU", False: "FALHOU", None: "NÃO DEU"}[ok]
    print(f"{marca} | {nome} | {detalhe}", flush=True)


def capturar(nome):
    (saida / f"{nome}.png").write_bytes(adb("exec-out", "screencap", "-p", texto=False))


def arvore():
    """O que o leitor de tela enxerga: textos e posições, da interface e do site."""
    aviso = ""
    for _ in range(4):
        # Apaga antes: se o comando falhar, o arquivo velho enganaria a prova.
        adb("shell", "rm", "-f", "/sdcard/tela.xml")
        aviso = adb("shell", "uiautomator dump /sdcard/tela.xml 2>&1")
        xml = adb("shell", "cat /sdcard/tela.xml 2>/dev/null")
        if "<node" in xml:
            return xml
        time.sleep(1)
    print(f"sem árvore da tela: {aviso.strip()[:200]}", flush=True)
    return ""


def achar(texto, tentativas=8):
    for _ in range(tentativas):
        for no in re.findall(r"<node [^>]*>", arvore()):
            if re.search(r'(text|content-desc)="[^"]*' + re.escape(texto), no):
                x1, y1, x2, y2 = map(int, re.search(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]", no).groups())
                if x2 > x1 and y2 > y1:
                    return (x1 + x2) // 2, (y1 + y2) // 2
        time.sleep(1)
    return None


def rolar():
    adb("shell", "input", "swipe", "500", "1500", "500", "1000", "400")
    time.sleep(1.2)


def achar_rolando(texto, vezes=6):
    """O leitor de tela só enxerga o que aparece, então o que está abaixo pede rolagem."""
    for _ in range(vezes):
        onde = achar(texto, 1)
        if onde:
            return onde
        rolar()
    return None


def tocar(texto):
    onde = achar(texto, 3) or achar_rolando(texto)
    if not onde:
        capturar("erro-sem-" + re.sub(r"\W+", "-", texto))
        raise Parou(f"não achei na tela: {texto}")
    adb("shell", "input", "tap", str(onde[0]), str(onde[1]))


def processo():
    return adb("shell", "pidof", APP).strip()


def travadas():
    return [l.strip() for l in adb("logcat", "-d", "-b", "all", "-s", "ActivityManager:E").splitlines() if f"ANR in {APP}" in l]


def por_que_fechou():
    """O Android guarda o motivo de cada vez que o app fechou: queda, trava ou falta de memória."""
    texto = adb("shell", "dumpsys", "activity", "exit-info", APP)
    (saida / "fechamentos.txt").write_text(texto)
    # A lista também traz os processos das páginas, que o sistema fecha o tempo todo.
    motivos = re.findall(rf"process={re.escape(APP)} reason=\d+ \(([^)]*)\)[^#]*?description=([^\n]*)", texto)
    return "; ".join(f"{m} {d}".strip() for m, d in motivos)[:300] or "o Android não registrou motivo"


def memoria(abas):
    """Soma o app e o processo do sistema que desenha as páginas, que o app não enxerga."""
    total = {}
    for linha in adb("shell", "ps", "-A", "-o", "PID,NAME").splitlines():
        partes = linha.split()
        if len(partes) == 2 and (partes[1] == APP or "webview" in partes[1]):
            # `dumpsys meminfo` pede os números ao próprio processo, e no Android 14 isso quebrou o
            # da página. O sistema já tem a conta, e ler de lá não mexe com ninguém.
            pss = re.search(r"^Pss:\s+(\d+)", adb("shell", "cat", f"/proc/{partes[0]}/smaps_rollup"), re.M)
            if pss:
                total[partes[1]] = total.get(partes[1], 0) + int(pss[1]) // 1024
    print(f"MEMORIA com {abas} aba(s): {total} soma {sum(total.values())} MB", flush=True)
    return {"abas": int(abas), "processos": total, "somaMB": sum(total.values())}


def seguir_provas(registro):
    memorias = []
    for bruta in registro.stdout:
        linha = bruta.decode("utf-8", "replace").rstrip()
        _, _, texto = linha.partition("QuatiProva: ")
        tipo, _, resto = texto.partition(" ")
        if tipo == "CAPTURA":
            time.sleep(0.6)
            capturar(resto)
        elif tipo == "MEMORIA":
            memorias.append(memoria(resto))
        elif tipo == "PROVA":
            r = json.loads(resto)
            anotar(r["nome"], r["ok"], r["detalhe"])
        elif tipo.startswith("HOSTIL"):
            (saida / f"{tipo.lower()}.json").write_text(json.dumps(json.loads(resto), indent=2, ensure_ascii=False))
        elif tipo == "FIM":
            return json.loads(resto), memorias
    return None, memorias


def servir():
    class Mudo(SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass

    s = ThreadingHTTPServer(("127.0.0.1", 8099), partial(Mudo, directory=str(PAGINAS)))
    threading.Thread(target=s.serve_forever, daemon=True).start()


def aviso_visivel():
    """`V` visível, `G` escondido, vazio se não existe. Vem da lista de vistas do próprio Android."""
    vistas = adb("shell", "dumpsys", "activity", "top")
    achado = re.search(r"\{\w+ ([VIG])\S* [^}]*paginas_aviso", vistas)
    return achado[1] if achado else ""


def fechar_e_abrir_tela_cheia():
    adb("shell", "input", "keyevent", "BACK")
    time.sleep(2)
    tocar("Vídeo em tela cheia")
    time.sleep(1)


def depois_das_provas(pid, dividem, versao):
    """O que só dá para ver de fora do app: leitor de tela, seletor de arquivo e queda."""
    tocar("Fechar")
    time.sleep(1)

    # O leitor de tela precisa enxergar a interface e o site ao mesmo tempo.
    tocar("2. Abrir página de teste")
    time.sleep(3)
    xml = arvore()
    (saida / "arvore-leitor-de-tela.xml").write_text(xml)
    na_interface, no_site = "Recarregar" in xml, "TOPO DA P" in xml
    anotar("Leitor de tela enxerga interface e site", na_interface and no_site, f"interface {na_interface}, site {no_site}")

    # Um site em tela cheia pode desenhar uma barra de endereço falsa, então o aviso é obrigatório.
    def trocas():
        return re.findall(r"TELACHEIA (true|false)", adb("logcat", "-d", "-s", "QuatiProva:I"))[ja:]
    ja = 0
    ja = len(trocas())
    tocar("Vídeo em tela cheia")
    time.sleep(1)
    capturar("08-aviso-tela-cheia")
    no_comeco = aviso_visivel()
    depois = no_comeco
    for _ in range(25):
        if depois != "V":
            break
        time.sleep(2)
        depois = aviso_visivel()
    # O texto vem do leitor de tela, que só lê com a tela parada. No motor antigo, o vídeo não
    # deixa, e ali vale a visibilidade. No novo, o texto exato é obrigatório: a barra de endereço,
    # por baixo, também tem o domínio, mas dentro do endereço.
    texto = "não lido nesta versão"
    if versao >= 36:
        fechar_e_abrir_tela_cheia()
        durante = arvore()
        texto = 'text="prova.quati.invalid"' in durante and "Para sair" in durante
    antes_de_voltar = trocas()
    adb("shell", "input", "keyevent", "BACK")
    time.sleep(2)
    # A árvore pode trazer o que está coberto, então quem diz que saiu é o motor.
    saiu = antes_de_voltar[-1:] == ["true"] and trocas() == [*antes_de_voltar, "false"] and "Recarregar" in arvore()
    anotar("Aviso de tela cheia e Voltar", no_comeco == "V" and depois == "G" and texto is not False and saiu,
           f"visível no começo: {no_comeco == 'V'}; sumiu sozinho: {depois == 'G'}; texto certo: {texto}; Voltar saiu: {saiu}")

    # Envio de arquivo: o toque é do sistema, e quem abre é o seletor do Android.
    rolar()
    capturar("08-antes-do-envio")
    tocar("Enviar uma foto")
    # `mCurrentFocus` mostrou a tela inicial com o seletor aberto, no Android 14. Esta é a tela
    # que o Android diz estar ativa.
    for _ in range(12):
        time.sleep(1)
        ativa = re.search(r"topResumedActivity=.*? u0 (\S+)", adb("shell", "dumpsys", "activity", "activities"))
        ativa = ativa[1] if ativa else "nenhuma"
        abriu = APP not in ativa and re.search(SELETORES, ativa, re.I) is not None
        if abriu:
            break
    capturar("08-envio-de-arquivo")
    anotar("Envio de arquivo abre o seletor", abriu, ativa[:120])
    if abriu:
        adb("shell", "input", "keyevent", "BACK")
        time.sleep(2)

    travou = travadas()
    anotar("O app não fechou nem travou durante as provas", processo() == pid and not travou, "; ".join(travou)[:200])

    # Por último, porque pode derrubar o app.
    for _ in range(4):
        if achar("Quebrar uma página", 1):
            break
        adb("shell", "input", "keyevent", "BACK")
        time.sleep(1.5)
    tocar("Quebrar uma página")
    if dividem:
        depois_de_reabrir(pid)
        return
    # Sem a confirmação de que a página caiu mesmo, esta prova não valeria nada.
    caiu = False
    for _ in range(15):
        time.sleep(1)
        caiu = "CAIU" in adb("logcat", "-d", "-s", "QuatiProva:I")
        if caiu or processo() != pid:
            break
    capturar("09-pagina-quebrada")
    if processo() != pid:
        anotar("Depois da queda, o app volta a funcionar", False, "o app inteiro fechou")
        return
    if not caiu:
        anotar("Depois da queda, o app volta a funcionar", False, "a página não caiu, ou o app não percebeu")
        return
    tocar("2. Abrir página de teste")
    time.sleep(4)
    xml = arvore()
    capturar("10-depois-da-queda")
    abriu = "Recarregar" in xml and "TOPO DA P" in xml
    anotar("Depois da queda, o app volta a funcionar", abriu, "o app nem fechou; " + ("outra página abriu" if abriu else "nenhuma página abre"))


def depois_de_reabrir(pid):
    """Motor antigo: a página leva a interface junto, então o app precisa abrir de novo sozinho."""
    novo = ""
    for _ in range(25):
        time.sleep(1)
        novo = processo()
        if novo and novo != pid:
            break
    time.sleep(6)
    capturar("09-reaberto")
    caiu = "INTERFACE CAIU" in adb("logcat", "-d", "-s", "Paginas:E")
    avisou = achar("O app abriu de novo") is not None
    abriu = False
    if novo and novo != pid:
        # As abas de antes se perdem: o app volta para a tela inicial.
        tocar("2. Abrir página de teste")
        time.sleep(4)
        xml = arvore()
        capturar("10-depois-da-queda")
        abriu = "Recarregar" in xml and "TOPO DA P" in xml and processo() == novo
    voltou = bool(novo) and novo != pid
    anotar("Depois da queda, o app volta a funcionar", caiu and voltou and avisou and abriu,
           f"queda da interface {caiu}; o app fechou e reabriu sozinho {voltou}; avisou {avisou}; outra página abriu {abriu}")


def conferir_obrigatorias(fim):
    """Prova que "não deu", ou que nem rodou, não pode virar aprovação."""
    passaram = {r["nome"] for r in resultados if r["ok"] is True}
    for nome in OBRIGATORIAS:
        if nome not in passaram and not any(r["nome"] == nome and r["ok"] is False for r in resultados):
            anotar(f"Obrigatória sem resultado: {nome}", False, "não rodou ou não deu para testar")
    if fim and fim["falhas"] and not any(r["ok"] is False for r in resultados):
        anotar("Contagem de falhas do app", False, str(fim["falhas"]))


def gravar(fim, memorias):
    (saida / "logcat.txt").write_text(adb("logcat", "-d", "-b", "main,system,crash,events", prazo=120))
    por_que_fechou()
    info = (fim or {}).get("info", {})
    dados = {"info": info, "resultados": resultados, "memorias": memorias, "segundos": round(time.time() - inicio)}
    (saida / "resultado.json").write_text(json.dumps(dados, indent=2, ensure_ascii=False))
    marca = {True: "✅", False: "❌", None: "➖"}
    linhas = [f"## {info.get('sistema', 'Android')}, motor {info.get('motor', '?')}", "", "| | Prova | Detalhe |", "|---|---|---|"]
    linhas += [f"| {marca[r['ok']]} | {r['nome']} | {r['detalhe'].replace('|', '/')} |" for r in resultados]
    linhas += [f"\nMemória com {m['abas']} aba(s): **{m['somaMB']} MB** ({m['processos']})" for m in memorias]
    # O app também manda observações que não são provas, como a divisão de processos.
    linhas += [f"\n{l}" for l in (fim or {}).get("linhas", []) if " | " not in l]
    (saida / "resumo.md").write_text("\n".join(linhas) + "\n")


def main():
    servir()
    # Só o administrador do emulador lê a memória dos outros processos.
    adb("root")
    adb("wait-for-device")
    adb("reverse", "tcp:8099", "tcp:8099")
    adb("shell", "settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    # A tela inicial do emulador às vezes trava ao ligar, e o aviso cobre o app. Sem aviso, o
    # Android fecha quem travou. Se for o nosso app, `travadas` e o número do processo mostram.
    adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")
    # Quem pede mais tempo ao Android recebe avisos mais longos. Aqui, dá tempo de ler a tela.
    adb("shell", "settings", "put", "secure", "accessibility_non_interactive_ui_timeout_ms", "30000")
    # O Android explica a tela cheia só na primeira vez, por cima do nosso aviso.
    adb("shell", "settings", "put", "secure", "immersive_mode_confirmations", "confirmed")
    print(adb("install", "-r", "-g", str(apk), prazo=180).strip(), flush=True)
    adb("logcat", "-G", "16M")
    adb("logcat", "-c")
    registro = subprocess.Popen(["adb", "logcat", "-v", "raw", "-v", "tag", "-s", "QuatiProva:I"], stdout=subprocess.PIPE)
    limite = threading.Timer(420, registro.kill)
    fim, memorias = None, []
    try:
        adb("shell", "am", "start", "-W", "-n", f"{APP}/.MainActivity")
        time.sleep(4)
        capturar("00-inicio")
        pid = processo()
        limite.start()
        tocar("1. Rodar provas")
        fim, memorias = seguir_provas(registro)
        if fim is None:
            capturar("erro-parou")
            situacao = "o app continuava aberto" if processo() == pid else f"o app fechou: {por_que_fechou()}"
            raise Parou(f"as provas de dentro do app não chegaram ao fim; {situacao}")
        frase = " ".join(l for l in fim["linhas"] if "no mesmo processo" in l)
        dividem, separados = "no mesmo processo: sim" in frase, "no mesmo processo: não." in frase
        versao = int(adb("shell", "getprop", "ro.build.version.sdk"))
        # Quem diz se dividem é o próprio app. Só o motor antigo do Android 14 pode dividir; no
        # novo, seria um defeito nosso, e o caminho mais brando não vale.
        anotar("Interface e sites em processos separados", separados or (False if versao >= 36 else None),
               f"API {versao}, motor {fim['info'].get('motor')}: " + ("separados" if separados else "dividem o mesmo" if dividem else "não informado"))
        depois_das_provas(pid, dividem and versao < 36, versao)
    except Parou as e:
        anotar("O roteiro chegou ao fim", False, str(e))
    finally:
        limite.cancel()
        registro.kill()
        conferir_obrigatorias(fim)
        gravar(fim, memorias)
    if any(r["ok"] is False for r in resultados):
        sys.exit(1)


main()
