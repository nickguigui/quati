#!/usr/bin/env python3
"""Instala o app neste Windows, como a pessoa faria, e roda as provas dele.

Uso: rodar_windows.py INSTALADOR PASTA_DE_SAIDA [--so TRECHO_DO_NOME]

Mexe no mouse, no teclado, em Downloads e no registro do usuário: é para uma máquina de prova. Sai com
erro se uma prova reprovar, ou se uma obrigatória não rodar.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
# Fora de uma janela de verdade, o Python daqui escreveria em uma codificação sem todas as letras.
sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")

import comum.aparencia  # noqa: E402, F401
import comum.seguranca  # noqa: E402, F401
import comum.uso  # noqa: E402, F401
import comum.vidro  # noqa: E402, F401
from comum.relatorio import Relatorio  # noqa: E402
from comum.rodada import conferir_lista, rodada  # noqa: E402
from comum.roteiro import PROVAS, W  # noqa: E402
from comum.servidor import A, Servidor  # noqa: E402
from windows import documentos, provas, sobras  # noqa: E402, F401
from windows.arquivos import Arquivos  # noqa: E402
from windows.qoto import DOWNLOADS, PASTA, Qoto  # noqa: E402


def main():
    leitor = argparse.ArgumentParser()
    leitor.add_argument("instalador", type=Path)
    leitor.add_argument("saida", type=Path)
    leitor.add_argument("--so")
    a = leitor.parse_args()

    relatorio = Relatorio(W, a.saida)
    conferir_lista(relatorio, PROVAS[W])
    q = Qoto(A, a.instalador)
    q.servidor_de_provas, q.saida, q.arquivos = Servidor(a.saida), a.saida, Arquivos(a.saida)

    def comecar():
        if PASTA.exists():
            raise SystemExit(f"já existe um Qoto aqui, em {PASTA}: as provas apagariam os dados dele")
        DOWNLOADS.mkdir(exist_ok=True)
        q.antes = provas.antes_de_instalar()
        q.instalar()
        q.ligar_inspecao()
        q.abrir_app()
        i = q.pagina("informacoes")
        relatorio.info = {"sistema": i["sistema"], "motor": i["motor"], "primeira tela": f"{q.demora:.1f} s"}
        if a.so:
            q.do_zero()

    try:
        passou = rodada(q, relatorio, PROVAS[W], comecar, a.so, limite=45 * 60)
    finally:
        q.matar()
        if q.programa:
            q.desligar_inspecao()
    sys.exit(0 if passou else 1)


if __name__ == "__main__":
    main()
