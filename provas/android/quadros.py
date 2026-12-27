"""Grava a tela quadro a quadro e lê, em uma coluna de pontos, onde estão a barra e cada linha de `linhas.html`."""

import re
import string

from comum.relatorio import controle
from comum.roteiro import png

from .aparelho import adb, shell

FILME = "/data/local/tmp/quadros.rgb"
#: Um ponto do filme são três da tela em cada sentido: é o que o emulador consegue gravar sem pular quadros.
FATOR = 3
#: A mesma lista de `linhas.html`.
TONS = (60, 150, 240)
CORES = [(r, g, b) for r in TONS for g in TONS for b in TONS if not r == g == b]
LINHA = 40
#: Uma coluna lida vira um texto: uma letra por cor de linha, `=` para o fundo da barra e `.` para o que não é nenhum dos dois.
LETRAS = string.ascii_lowercase[:len(CORES)]
#: De cima para baixo: a barra, que acaba no risco dela; as linhas, com até dois pontos borrados entre uma e outra; a
#: barra de baixo. O risco tem um ponto, às vezes partido em dois, e o filme encolhido borra mais um de cada lado.
INTEIRA = re.compile(r"(?:=*\.{1,4})?[a-x]+(?:\.{1,2}[a-x]+)*(?:\.{1,4}=*)?")


def gravar(largura, altura, comandos):
    """Os quadros da tela enquanto o aparelho faz os `comandos`. Só há um quadro novo quando algo muda na tela."""
    tamanho = largura * altura * 3
    shell(f"rm -f {FILME}; screenrecord --output-format=raw-frames --size {largura}x{altura} {FILME} & G=$!; "
          f"for i in $(seq 50); do [ -s {FILME} ] && break; sleep 0.1; done; {comandos}; sleep 0.7; kill -INT $G; wait $G", prazo=60)
    cru = adb("exec-out", "cat", FILME, texto=False)
    shell(f"rm -f {FILME}")
    controle(len(cru) >= tamanho, f"a gravação da tela não trouxe nenhum quadro inteiro: {len(cru)} bytes")
    return [cru[i:i + tamanho] for i in range(0, len(cru) - tamanho + 1, tamanho)]


def coluna(quadro, largura, x):
    return list(zip(quadro[x * 3::largura * 3], quadro[x * 3 + 1::largura * 3], quadro[x * 3 + 2::largura * 3]))


def ler(pontos, fundo):
    """O texto de uma coluna."""
    vistas = {}

    def letra(cor):
        for nome, outra, folga in [("=", fundo, 6), *((l, c, 24) for l, c in zip(LETRAS, CORES))]:
            if max(abs(a - b) for a, b in zip(cor, outra)) <= folga:
                return nome
        return "."
    return "".join(vistas.get(cor) or vistas.setdefault(cor, letra(cor)) for cor in pontos)


def posicao(texto, linha):
    """Em que altura da página está o alto do texto lido, em pontos do filme, ou `None`. Dá a volta a cada 24 linhas."""
    volta, achadas = linha * len(CORES), []
    linhas = [(LETRAS.index(m[1]), m.start(), m.end()) for m in re.finditer(r"([a-x])\1{4,}", texto)]
    for (uma, _, acaba), (outra, comeca, _) in zip(linhas, linhas[1:]):
        if outra == (uma + 1) % len(CORES) and comeca - acaba <= 3:
            achadas.append((outra * linha - (acaba + comeca) / 2) % volta)
    if not achadas:
        return None
    # A média, contada a partir da primeira: perto da volta, 1 e 839 são vizinhas.
    return (achadas[0] + sum(diferenca(a, achadas[0], volta) for a in achadas) / len(achadas)) % volta


def diferenca(para, de, volta):
    return (para - de + volta / 2) % volta - volta / 2


def olhar(textos, linha, desce):
    """O que há de errado no filme, por número do quadro, e quanto a página andou ao todo.

    A pessoa puxa em um sentido só, então o texto só anda nesse sentido: um quadro em que ele recua é um pulo."""
    volta, errados, andou, antes = linha * len(CORES), {}, 0, None
    for n, texto in enumerate(textos):
        if not INTEIRA.fullmatch(texto):
            errados[n] = "faixa vazia: " + resumir(texto)
        agora = posicao(texto, linha)
        if agora is None:
            continue
        if antes is not None:
            passo = diferenca(agora, antes, volta) * (1 if desce else -1)
            andou += passo
            if passo < -2:
                errados[n] = f"{errados.get(n, '')} o texto recuou {-passo * FATOR:.0f} pixels de um quadro para o outro".strip()
        antes = agora
    return errados, andou


def resumir(texto):
    """De cima para baixo, o que há na tela: `barra 56, risco 1, página 640`."""
    nomes = {"=": "barra", ".": "outra cor"}
    partes = [(nomes.get(m[0][0], "página"), len(m[0])) for m in re.finditer(r"=+|\.+|[a-x]+(?:\.{1,2}[a-x]+)*", texto)]
    return ", ".join(f"{nome} {quantos * FATOR}" for nome, quantos in partes)


def guardar(q, nome, quadros, largura, altura, quais):
    for n in quais:
        if 0 <= n < len(quadros):
            (q.saida / f"{nome}-{n:03}.png").write_bytes(png(largura, altura, quadros[n]))
