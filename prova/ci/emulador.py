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

apk, saida = Path(sys.argv[1]), Path(sys.argv[2])
saida.mkdir(parents=True, exist_ok=True)
inicio = time.time()
resultados = []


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
    for _ in range(6):
        adb("shell", "uiautomator", "dump", "/sdcard/tela.xml")
        xml = adb("shell", "cat", "/sdcard/tela.xml")
        if "<node" in xml:
            return xml
        time.sleep(1)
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


def tocar(texto):
    onde = achar(texto)
    if not onde:
        capturar("erro-sem-" + re.sub(r"\W+", "-", texto))
        raise SystemExit(f"não achei na tela: {texto}")
    adb("shell", "input", "tap", str(onde[0]), str(onde[1]))


def processo():
    return adb("shell", "pidof", APP).strip()


def memoria(abas):
    """Soma o app e o processo do sistema que desenha as páginas, que o app não enxerga."""
    total = {}
    for linha in adb("shell", "ps", "-A", "-o", "PID,NAME").splitlines():
        partes = linha.split()
        if len(partes) == 2 and (partes[1] == APP or "webview" in partes[1]):
            pss = re.search(r"TOTAL(?: PSS)?:?\s+(\d+)", adb("shell", "dumpsys", "meminfo", partes[0]))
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


def main():
    servir()
    adb("reverse", "tcp:8099", "tcp:8099")
    adb("shell", "settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    print(adb("install", "-r", "-g", str(apk), prazo=180).strip(), flush=True)
    adb("logcat", "-c")
    registro = subprocess.Popen(["adb", "logcat", "-v", "raw", "-v", "tag", "-s", "QuatiProva:I"], stdout=subprocess.PIPE)
    limite = threading.Timer(420, registro.kill)
    limite.start()
    adb("shell", "am", "start", "-W", "-n", f"{APP}/.MainActivity")
    time.sleep(4)
    capturar("00-inicio")
    pid = processo()

    tocar("1. Rodar provas")
    fim, memorias = seguir_provas(registro)
    limite.cancel()
    registro.kill()
    if fim is None:
        capturar("erro-parou")
        anotar("As provas chegaram ao fim", False, "o app parou no meio")

    if fim is not None:
        tocar("Fechar")
        time.sleep(1)

        # O leitor de tela precisa enxergar a interface e o site ao mesmo tempo.
        tocar("2. Abrir página de teste")
        time.sleep(3)
        xml = arvore()
        (saida / "arvore-leitor-de-tela.xml").write_text(xml)
        anotar("Leitor de tela enxerga interface e site", "Recarregar" in xml and "TOPO DA P" in xml)

        # Envio de arquivo: o toque é do sistema, e quem abre é o seletor do Android.
        onde = achar("Enviar uma foto")
        if onde:
            adb("shell", "input", "tap", str(onde[0]), str(onde[1] + 90))
            time.sleep(4)
            foco = adb("shell", "dumpsys", "window")
            foco = next((l for l in foco.splitlines() if "mCurrentFocus" in l), "")
            capturar("08-envio-de-arquivo")
            abriu = bool(foco) and APP not in foco
            anotar("Envio de arquivo abre o seletor", abriu, foco.strip()[:120])
            if abriu:
                adb("shell", "input", "keyevent", "BACK")
                time.sleep(2)
        else:
            anotar("Envio de arquivo abre o seletor", None, "não achei o campo na tela")

        anotar("O app não fechou durante as provas", processo() == pid)

        # Por último, porque pode derrubar o app.
        for _ in range(4):
            if achar("Quebrar uma página", 1):
                break
            adb("shell", "input", "keyevent", "BACK")
            time.sleep(1.5)
        adb("shell", "input", "swipe", "500", "1500", "500", "500", "300")
        time.sleep(1)
        tocar("Quebrar uma página")
        time.sleep(6)
        capturar("09-pagina-quebrada")
        vivo = processo() == pid
        anotar("Página que quebra não derruba o app", vivo, "o app continuou" if vivo else "o app inteiro fechou")

    adb_log = adb("logcat", "-d", "-t", "3000", prazo=60)
    (saida / "logcat.txt").write_text(adb_log)
    info = (fim or {}).get("info", {})
    dados = {"info": info, "resultados": resultados, "memorias": memorias, "segundos": round(time.time() - inicio)}
    (saida / "resultado.json").write_text(json.dumps(dados, indent=2, ensure_ascii=False))
    marca = {True: "✅", False: "❌", None: "➖"}
    linhas = [f"## {info.get('sistema', 'Android')}, motor {info.get('motor', '?')}", "", "| | Prova | Detalhe |", "|---|---|---|"]
    linhas += [f"| {marca[r['ok']]} | {r['nome']} | {r['detalhe'].replace('|', '/')} |" for r in resultados]
    linhas += [f"\nMemória com {m['abas']} aba(s): **{m['somaMB']} MB** ({m['processos']})" for m in memorias]
    (saida / "resumo.md").write_text("\n".join(linhas) + "\n")
    if any(r["ok"] is False for r in resultados):
        sys.exit(1)


main()
