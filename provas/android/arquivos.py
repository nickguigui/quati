"""Os arquivos da pessoa no aparelho."""

from comum.relatorio import exigir
from comum.roteiro import Preparados

from .aparelho import enviar


class Arquivos(Preparados):
    """Já em Downloads. Cada um vai para o aparelho uma vez só."""

    def endereco(self, nome, criar):
        if nome not in self.prontos:
            endereco = enviar(self.criar(nome, criar))
            exigir(endereco, f"o Android não listou {nome} em Downloads")
            self.prontos[nome] = endereco
        return self.prontos[nome]

    def tipo(self, endereco):
        nome = next((n for n, e in self.prontos.items() if e == endereco), "")
        return "application/zip" if nome.endswith(".zip") else "text/html"
