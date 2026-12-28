"""Faz os ícones do app e o nome a partir do desenho da logo, com os vãos recortados de verdade.

Uso: python3 ferramentas/logo/gerar.py
Precisa de: node 22.18 ou mais novo, Playwright com Chromium, e pip install skia-pathops fonttools brotli pillow
"""
import json
import math
import re
import shutil
import subprocess
import tempfile
from pathlib import Path as Caminho

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from pathops import LineCap, LineJoin, Path, PathOp, op
from PIL import Image

AQUI = Caminho(__file__).resolve().parent
RAIZ = AQUI.parents[1]
ICONES = RAIZ / "app/icons"
ANDROID = RAIZ / "app/gen/android/app/src/main/res"
CORPO, ANEL, FIO, PALHA = "#2b130b", "#d9571f", "#ffe8c4", "#f7c35c"
# O menor círculo que cobre o desenho, na grade de 24: centro e raio.
CIRCULO = (13, 11.8, 11.8)

d = json.loads(subprocess.run(["node", "--no-warnings", AQUI / "desenho.mjs"], check=True, capture_output=True, text=True).stdout)


def forma(texto, matriz=(1, 0, 0, 1, 0, 0)):
    p = Path()
    # Cada pedaço é um contorno próprio: somados, os anéis vizinhos não se anulam.
    for pedaco in re.findall(r"M[^M]*", texto):
        um = Path()
        parse_path(pedaco, TransformPen(um.getPen(), matriz))
        p = op(p, um, PathOp.UNION)
    return p


def risco(texto, largura, matriz=(1, 0, 0, 1, 0, 0), pontas=LineCap.BUTT_CAP):
    """O traço virado área. Na escala do desenho, a cabeça não muda de tamanho."""
    p = Path()
    parse_path(texto, TransformPen(p.getPen(), matriz))
    p.stroke(largura, pontas, LineJoin.ROUND_JOIN, 4)
    p.convertConicsToQuads(0.01)
    p.simplify()
    return p


soma = lambda a, b: op(a, b, PathOp.UNION)
menos = lambda a, b: op(a, b, PathOp.DIFFERENCE)

x, y, g, s = map(float, re.findall(r"-?[\d.]+", d["cabeca"]))
CABECA = (s * math.cos(math.radians(g)), s * math.sin(math.radians(g)), -s * math.sin(math.radians(g)), s * math.cos(math.radians(g)), x, y)


def bola(cx, cy, r):
    return forma(f"M{cx - r} {cy}A{r} {r} 0 0 1 {cx + r} {cy}A{r} {r} 0 0 1 {cx - r} {cy}Z", CABECA)


def sem_lascas(p):
    """Tira os pontinhos que sobram entre um recorte e outro. O menor pedaço de verdade é o olho."""
    limpo = Path()
    for contorno in p.contours:
        if abs(contorno.area) > 0.4:
            contorno.draw(limpo.getPen(allow_open_paths=False))
    return limpo


def logo(miudo=False):
    """As partes, cada uma só onde aparece: corpo, anéis e fios. Miúda, sem fios, olhos e língua."""
    cabeca = forma(d["desenhoDaCabeca"], CABECA)
    corpo_cima = soma(forma(d["corpoCima"]), cabeca)
    vao = soma(risco(d["vao"], 2 * d["larguraDoVao"]), risco(d["vaoDaCabeca"], 2 * d["larguraDoVao"], CABECA))
    corpo = forma(d["corpo"])
    anel = op(forma(d["anel"]), corpo, PathOp.INTERSECTION)
    fio = Path() if miudo else menos(op(forma(d["fio"]), corpo, PathOp.INTERSECTION), anel)
    fora = soma(vao, corpo_cima)
    corpo, anel, fio = menos(menos(corpo, soma(anel, fio)), fora), menos(anel, fora), menos(fio, fora)
    if not miudo:
        olhos = soma(*(bola(*o, d["olho"]) for o in d["olhos"]))
        lingua = menos(risco(d["desenhoDaLingua"], 0.75, CABECA, LineCap.ROUND_CAP), cabeca)
        corpo, anel, fio = menos(corpo, lingua), soma(anel, lingua), soma(fio, olhos)
        corpo_cima = menos(corpo_cima, olhos)
    return [sem_lascas(p) for p in (soma(corpo, corpo_cima), anel, fio)]


def texto(p, casas=2, escala=1, dx=0, dy=0):
    caneta = SVGPathPen(None, ntos=lambda v: f"{round(v, casas):g}")
    p.draw(TransformPen(caneta, (escala, 0, 0, escala, dx, dy)))
    return caneta.getCommands()


def no_circulo(meio, raio):
    """Escala e posição para o círculo da logo ficar com este centro e raio."""
    e = raio / CIRCULO[2]
    return e, meio - CIRCULO[0] * e, meio - CIRCULO[1] * e


def svg_do_icone(partes, margem, raio):
    e, dx, dy = no_circulo(256, raio)
    fundo = f'<rect x="{margem}" y="{margem}" width="{512 - 2 * margem}" height="{512 - 2 * margem}" rx="108" fill="{PALHA}"/>'
    desenho = "".join(f'\n  <path fill="{cor}" d="{texto(p, 1, e, dx, dy)}"/>' for p, cor in zip(partes, (CORPO, ANEL, FIO)) if texto(p))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">\n  {fundo}{desenho}\n</svg>\n'


def vetor(partes, cores):
    """O ícone adaptável: 108 de lado, e só o círculo de 72 aparece sempre."""
    e, dx, dy = no_circulo(54, 30)
    desenho = "".join(f'\n    <path\n        android:fillColor="{cor.upper()}"\n        android:pathData="{texto(p, 2, e, dx, dy)}" />' for p, cor in zip(partes, cores))
    return f"""<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">{desenho}
</vector>
"""


def nome(partes):
    """O nome: a logo é o Q, e "oto" vem da letra do app."""
    fonte = instantiateVariableFont(TTFont(RAIZ / "interface/src/estilos/fontes/onest-latino.woff2"), {"wght": 700})
    letras, tabela, corpo = fonte.getGlyphSet(), fonte.getBestCmap(), 92
    e = corpo / fonte["head"].unitsPerEm
    oto, onde = Path(), 74.5
    for letra in "oto":
        um = Path()
        letras[tabela[ord(letra)]].draw(TransformPen(um.getPen(glyphSet=letras), (e, 0, 0, -e, onde, 63.6)))
        oto = soma(oto, um)
        onde += letras[tabela[ord(letra)]].width * e - 0.045 * corpo
    maior = 3.62
    q = [Path(), Path(), Path()]
    for destino, p in zip(q, partes):
        p.draw(TransformPen(destino.getPen(), (maior, 0, 0, maior, -1.8 * maior, -0.8 * maior)))
    q[0] = soma(q[0], oto)
    caixas = [p.bounds for p in q]
    esq, cima = min(c[0] for c in caixas), min(c[1] for c in caixas)
    larg, alt = math.ceil(max(c[2] for c in caixas) - esq), math.ceil(max(c[3] for c in caixas) - cima)
    linhas = "".join(f'\n      <path fill="{cor}" d="{texto(p, 1, 1, -esq, -cima)}" />' for p, cor in zip(q, ("currentColor", "var(--color-anel)", "var(--color-creme)")))
    return f"""import type {{ SVGProps }} from 'react'

/** O nome: o Q é a logo. Tudo em curvas: não depende da fonte. Sai de `ferramentas/logo/gerar.py`. */
export function Marca(props: SVGProps<SVGSVGElement>) {{
  return (
    <svg role="img" aria-label="Qoto" viewBox="0 0 {larg} {alt}" width={{{round(larg * 0.71)}}} {{...props}}>{linhas}
    </svg>
  )
}}
"""


def pintar(svg, lado, destino):
    """O Chromium pinta: é o mesmo desenho que o app mostra."""
    trabalhos.append({"svg": svg, "lado": lado, "destino": str(destino)})


grande, miudo = logo(), logo(miudo=True)
(ICONES / "icone.svg").write_text(svg_do_icone(grande, 16, 202))
(ICONES / "icone-pequeno.svg").write_text(svg_do_icone(miudo, 0, 232))
(RAIZ / "interface/src/marca/Marca.tsx").write_text(nome(grande))
silhueta = soma(grande[0], soma(grande[1], Path()))
for pasta in (ICONES / "android/drawable", ANDROID / "drawable"):
    (pasta / "ic_launcher_foreground.xml").write_text(vetor(grande, (CORPO, ANEL, FIO)))
    # De uma cor só, os fios e os olhos ficam vazados.
    (pasta / "ic_launcher_monochrome.xml").write_text(vetor([silhueta], ["#ffffff"]))

trabalhos = []
nomes = {"32x32.png": 32, "64x64.png": 64, "128x128.png": 128, "128x128@2x.png": 256, "icon.png": 512, "StoreLogo.png": 50}
nomes |= {f"Square{n}x{n}Logo.png": n for n in (30, 44, 71, 89, 107, 142, 150, 284, 310)}
with tempfile.TemporaryDirectory() as pasta:
    solto = {n: Caminho(pasta) / f"{n}.png" for n in (16, 24, 32, 48, 64, 128, 256, 512, 1024)}
    for destino, lado in [(ICONES / n, t) for n, t in nomes.items()] + [(p, n) for n, p in solto.items()]:
        pintar((ICONES / ("icone-pequeno.svg" if lado <= 48 else "icone.svg")).read_text(), lado, destino)
    subprocess.run([shutil.which("node"), AQUI / "pintar.cjs"], check=True, input=json.dumps(trabalhos), text=True)
    abrir = lambda *lados: [Image.open(solto[n]).convert("RGBA") for n in lados]
    ico = abrir(256, 16, 24, 32, 48, 64)
    ico[0].save(ICONES / "icon.ico", append_images=ico[1:], sizes=[i.size for i in ico])
    icns = abrir(1024, 32, 64, 256, 512)
    icns[0].save(ICONES / "icon.icns", append_images=icns[1:])
