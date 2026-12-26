"""Os arquivos da pessoa, em uma pasta com espaço e acento no nome."""

from comum.roteiro import Preparados


class Arquivos(Preparados):
    def __init__(self, pasta):
        super().__init__((pasta / "pasta da pessoa é aqui").resolve())
        self.pasta.mkdir(parents=True, exist_ok=True)

    def endereco(self, nome, criar):
        if nome not in self.prontos:
            self.prontos[nome] = self.criar(nome, criar)
        return self.prontos[nome]
