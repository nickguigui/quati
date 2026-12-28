"""O pedaço de download que fica quando o app fecha no meio. Ele sai ao reabrir, e o que é da pessoa fica."""

import hashlib
import json
import os
import time
from pathlib import Path, PureWindowsPath

from comum.qoto import esperar
from comum.relatorio import controle, exigir
from comum.roteiro import W, prova
from comum.servidor import A
from comum.uso import baixar

#: Estes têm de sair. Um para de receber muito antes da queda; os outros ainda recebem na hora dela.
PARADO, CHEGANDO = "parado.bin", ("chegando-1.bin", "chegando-2.bin")


def notas(q):
    """O que o app anotou de cada download em andamento, pelo nome do arquivo."""
    try:
        lista = json.loads((Path(q.DADOS) / "andando.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {PureWindowsPath(n["caminho"]).name: n for n in lista.values()}


def no_disco(arquivo):
    """O que o Windows diz do arquivo agora, com as medidas da anotação. `None` se ele não está lá."""
    try:
        e = arquivo.stat()
    except OSError:
        return None
    return {"tamanho": e.st_size, "marca": {"criado": getattr(e, "st_birthtime_ns", e.st_ctime_ns), "numero": e.st_ino}, "mexido": int(e.st_mtime)}


def conteudo(arquivo):
    return hashlib.sha256(arquivo.read_bytes()).hexdigest() if arquivo.exists() else "sumiu"


def comecar(q, nome, resto=""):
    """Um download em uma aba só dele. Volta com ele anotado pelo app e guardado na lista de downloads."""
    site, desde = q.abrir(A + "/nada.html"), q.marca()
    site.tocar("body")
    site.avaliar(f"void setTimeout(() => {{ location.href = '/lento?nome={nome}{resto}' }}, 0)")
    controle(q.aviso("baixa", desde, 15, lambda b: b["recebido"] > 0, nome=nome), f"{nome}: o download não começou com este nome: {q.ultimo('baixa', desde)}")
    anotado = esperar(lambda: notas(q).get(nome, {}).get("tamanho") and any(b["nome"] == nome for b in q.cmd("baixas_listar")), 10)
    controle(anotado, f"{nome}: o app não anotou o download em andamento: {notas(q)}")


def trocar(arquivo, bytes_a_mais):
    """A pessoa guarda o pedaço com outro nome e põe um arquivo dela no lugar."""
    tamanho = arquivo.stat().st_size
    arquivo.rename(arquivo.with_name("guardado-" + arquivo.name))
    arquivo.write_bytes(b"da pessoa " * ((tamanho + bytes_a_mais) // 10 + 1))
    os.truncate(arquivo, tamanho + bytes_a_mais)


def mexer(arquivo):
    """O mesmo arquivo, gravado por outro programa dois minutos depois."""
    depois = time.time() + 120
    os.utime(arquivo, (depois, depois))


@prova(W, "Pedaço de download sai ao reabrir, e o arquivo da pessoa fica")
def sobras(q):
    da_pessoa = {"do-mesmo-tamanho.bin": lambda a: trocar(a, 0), "maior.bin": lambda a: trocar(a, 1000), "mexido.bin": mexer}
    pedacos = (PARADO, *CHEGANDO)
    cresceram, rodadas = 0, ("fechado no X", *["morto"] * 4)
    todos = [*pedacos, *da_pessoa, "pronto.bin", *("guardado-" + n for n in da_pessoa)]

    def apagar():
        for nome in todos:
            q.apagar_baixado(nome)
    try:
        for vez, como in enumerate(rodadas):
            apagar()
            mexidos = da_pessoa if como == "morto" else {}
            pronto = baixar(q, q.abrir(A + "/nada.html"), "/pequeno?nome=pronto.bin")
            controle(pronto and pronto["estado"] == "pronta", f"o download que devia terminar não terminou: {pronto}")
            # Estes andam devagar, para nenhum terminar enquanto os outros começam.
            for nome in mexidos:
                comecar(q, nome, "&passo=0.4")
            comecar(q, PARADO, "&para=1000000")
            for nome in CHEGANDO:
                comecar(q, nome)
            # O parado já não recebe nada há um tempo, e os outros continuam.
            time.sleep(2.5)
            anotados = notas(q)
            controle(set(anotados) == {*pedacos, *mexidos}, f"o app devia ter anotado os que andam, e anotou {sorted(anotados)}")
            q.matar() if como == "morto" else q.fechar_pela_janela()
            anotados = notas(q)
            for nome, fazer in mexidos.items():
                controle((q.DOWNLOADS / nome).exists(), f"{nome}: o pedaço já não estava lá antes de a pessoa mexer")
                fazer(q.DOWNLOADS / nome)
            antes = {nome: no_disco(q.DOWNLOADS / nome) for nome in todos}
            certos = {nome: conteudo(q.DOWNLOADS / nome) for nome in todos if nome not in pedacos and antes[nome]}
            if como == "morto":
                controle(all(antes[nome] for nome in pedacos), f"a queda não deixou pedaço, então sumir não provaria nada: {antes}")
                cresceram += sum(antes[nome]["tamanho"] > anotados[nome]["tamanho"] for nome in pedacos)
            q.abrir_app()

            def explicar(nome):
                return f"\n  {nome}: anotado {anotados.get(nome)}; achado antes de reabrir {antes[nome]}; agora {no_disco(q.DOWNLOADS / nome)}"
            esperar(lambda: not any((q.DOWNLOADS / nome).exists() for nome in pedacos), 10)
            ficaram = [nome for nome in pedacos if (q.DOWNLOADS / nome).exists()]
            exigir(not ficaram, f"rodada {vez + 1}, {como}: o pedaço ficou em Downloads, com o nome de um arquivo bom:" + "".join(map(explicar, ficaram)))
            # Os da pessoa também não podem sair um pouco depois.
            time.sleep(1.5)
            mudaram = [nome for nome, certo in certos.items() if conteudo(q.DOWNLOADS / nome) != certo]
            exigir(not mudaram, f"rodada {vez + 1}, {como}: o app apagou ou mudou arquivo da pessoa:" + "".join(map(explicar, mudaram)))
            estados = {b["nome"]: b["estado"] for b in reversed(q.cmd("baixas_listar"))}
            exigir(all(estados.get(nome) == "falhou" for nome in pedacos) and estados.get("pronto.bin") == "pronta",
                   f"rodada {vez + 1}, {como}: na lista de downloads, ficou {({n: estados.get(n) for n in (*pedacos, 'pronto.bin')})}")
    finally:
        apagar()
    controle(cresceram, "nenhum pedaço recebeu dados depois da última anotação, então faltou provar o caso mais comum de uma queda")
    return (f"fechado no X e {len(rodadas) - 1} quedas; {cresceram} pedaços tinham recebido mais depois da última anotação; "
            "ficam o trocado, o maior, o mexido depois e o pronto")
