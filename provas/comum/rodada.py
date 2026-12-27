"""Roda uma lista de provas em um app já aberto, e guarda o que ajuda a entender cada reprovação."""

import json
import re
import signal
import threading
import time
import traceback
from pathlib import Path

from .inspecao import Desligou, ErroNaPagina
from .qoto import Recusou, SemAparelho
from .relatorio import NaoDeu, Reprovou

#: Uma máquina presa não pode gastar a tarde toda. O que faltar aparece como obrigatória sem resultado. No
#: `fase-1.yml`, o emulador tem 35 minutos, e ainda precisa ligar.
LIMITE = 25 * 60
INTEIRO = "O app não fechou nem travou durante as provas"
SEM_CONVERSA = (Desligou, ErroNaPagina, SemAparelho)


class Tempo(BaseException):
    """Mandaram parar, ou passou do limite. Não é `Exception` para nenhuma prova engolir."""


def rodar(q, relatorio, nome, funcao, opcional):
    comeco = time.monotonic()
    q.observacoes.clear()
    try:
        q.desobstruir()
        detalhe, ok = funcao(q), True
    except NaoDeu as e:
        detalhe, ok = str(e), None if opcional else False
    except Reprovou as e:
        detalhe, ok = str(e), False
    except Recusou as e:
        detalhe, ok = f"o app recusou um comando que devia aceitar: {e.codigo}", False
    except SEM_CONVERSA as e:
        detalhe, ok = f"a conversa com o app parou: {e}", False
    except Exception as e:  # noqa: BLE001 - erro do roteiro também reprova, e as outras provas seguem
        traceback.print_exc()
        onde = traceback.extract_tb(e.__traceback__)[-1]
        detalhe, ok = f"erro do roteiro: {type(e).__name__}: {e} ({Path(onde.filename).name}:{onde.lineno})", False
    relatorio.anotar(nome, ok, "; ".join(filter(None, [detalhe, *q.observacoes])), time.monotonic() - comeco)
    if ok is False:
        diagnostico(q, relatorio, nome)
    return ok


def diagnostico(q, relatorio, nome):
    """O que ajuda a entender uma reprovação sem ter o emulador por perto."""
    base = q.saida / ("falha-" + re.sub(r"\W+", "-", nome.lower()).strip("-")[:60])
    try:
        q.capturar(base.with_suffix(".png"))
        dados = {**q.situacao(), "pedidos_ao_servidor": q.servidor_de_provas.pedidos[-15:]}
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
            if q.no_comeco() and q.na_frente():
                return
        except (Recusou, *SEM_CONVERSA):
            pass
    for vez in range(2):
        try:
            return q.do_zero()
        except (Recusou, *SEM_CONVERSA) as e:
            print(f"não consegui reabrir o app ({vez + 1}): {e}", flush=True)


def conferir_lista(relatorio, provas):
    escritas = {nome for nome, _, opcional in provas if not opcional}
    if escritas != set(relatorio.obrigatorias) - {INTEIRO}:
        raise SystemExit(f"obrigatorias.json e as provas não batem: {escritas ^ set(relatorio.obrigatorias)}")


def parar(*_):
    raise Tempo


def rodada(q, relatorio, provas, preparar, so=None, limpo=True, limite=LIMITE):
    """`preparar` deixa o app pronto para a primeira prova. Sem `limpo`, cada prova cuida do app sozinha.
    A ordem é a de `obrigatorias.json`, e as opcionais ficam para o fim."""
    ordem = {nome: n for n, nome in enumerate(relatorio.obrigatorias)}
    provas = sorted(provas, key=lambda p: ordem.get(p[0], len(ordem)))
    signal.signal(signal.SIGTERM, parar)
    relogio = threading.Timer(limite, lambda: signal.raise_signal(signal.SIGTERM))
    relogio.daemon = True
    relogio.start()
    try:
        preparar()
        for nome, funcao, opcional in provas:
            if so and so.lower() not in nome.lower():
                continue
            ok = rodar(q, relatorio, nome, funcao, opcional)
            if limpo:
                limpar(q, refazer=ok is False)
        if limpo:
            caiu = q.quedas()
            relatorio.anotar(INTEIRO, not caiu, "; ".join(caiu)[:300])
    except Tempo:
        print("parou no meio: o tempo acabou", flush=True)
    except (Recusou, *SEM_CONVERSA) as e:
        relatorio.anotar("O roteiro chegou ao fim", False, str(e))
        diagnostico(q, relatorio, "roteiro")
    finally:
        relogio.cancel()
        passou = True if so else relatorio.cobrar()
        try:
            q.registros(relatorio.saida)
        except (OSError, *SEM_CONVERSA) as e:
            print(e, flush=True)
        if q.desenhou:
            relatorio.info["barra pronta para digitar"] = f"em até {q.desenhou:.1f} s"
        relatorio.gravar()
        for sobra in relatorio.saida.glob("certificado-ruim.pem*"):
            sobra.unlink()
    return passou
