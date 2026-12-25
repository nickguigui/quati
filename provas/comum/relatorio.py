"""Guarda o que cada prova deu e cobra as obrigatórias."""

import json
import time
from pathlib import Path

LISTAS = json.loads((Path(__file__).resolve().parent.parent / "obrigatorias.json").read_text(encoding="utf-8"))
MARCA = {True: "✅", False: "❌", None: "➖"}


class Reprovou(Exception):
    """A prova rodou, e o app não fez o que devia."""


class NaoDeu(Exception):
    """Aqui não dá para testar. Em prova obrigatória, isso reprova do mesmo jeito."""


def exigir(certo, texto):
    if not certo:
        raise Reprovou(texto)


def controle(certo, texto):
    """A mesma checagem em um caso que tem de dar o contrário. Sem isto, passar não provaria nada."""
    if not certo:
        raise Reprovou(f"o controle não funcionou, então a prova não vale: {texto}")


class Relatorio:
    def __init__(self, parte, saida):
        self.parte, self.saida = parte, Path(saida)
        self.saida.mkdir(parents=True, exist_ok=True)
        self.inicio = time.time()
        self.resultados = []
        self.info = {}
        self.obrigatorias = LISTAS[parte]

    def anotar(self, nome, ok, detalhe="", segundos=0):
        self.resultados.append({"nome": nome, "ok": ok, "detalhe": detalhe, "segundos": round(segundos, 1)})
        print(f"{ {True: 'PASSOU', False: 'FALHOU', None: 'NÃO DEU'}[ok]} | {nome} | {detalhe} | {segundos:.0f} s", flush=True)
        self.gravar()

    def faltam(self):
        vistas = {r["nome"]: r["ok"] for r in self.resultados}
        return [n for n in self.obrigatorias if vistas.get(n) is None]

    def cobrar(self):
        """Prova que não rodou, ou que "não deu", não pode virar aprovação."""
        for nome in self.faltam():
            self.anotar(f"Obrigatória sem resultado: {nome}", False, "não rodou ou não deu para testar")
        return not any(r["ok"] is False for r in self.resultados)

    def gravar(self):
        """A cada prova, para o resumo existir mesmo se o roteiro for morto no meio."""
        dados = {"parte": self.parte, "info": self.info, "resultados": self.resultados, "segundos": round(time.time() - self.inicio)}
        (self.saida / "resultado.json").write_text(json.dumps(dados, indent=2, ensure_ascii=False), encoding="utf-8")
        passaram = sum(r["ok"] is True for r in self.resultados)
        linhas = [
            f"## {self.parte}: {passaram} de {len(self.resultados)} em {dados['segundos']} s", "",
            " · ".join(f"{n}: {v}" for n, v in self.info.items()), "",
            "| | Prova | Detalhe | s |", "|---|---|---|---|",
        ]
        linhas += [
            f"| {MARCA[r['ok']]} | {r['nome']} | {limpar(r['detalhe'])} | {r['segundos']:.0f} |" for r in self.resultados
        ]
        (self.saida / "resumo.md").write_text("\n".join(linhas) + "\n", encoding="utf-8")


def limpar(texto):
    """O detalhe pode ter pedaço de site, e o resumo vira página do GitHub."""
    return str(texto).replace("|", "/").replace("\n", " ").replace("<", "&lt;")[:900]
