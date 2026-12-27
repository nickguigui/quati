"""O emulador visto de fora: toques, telas do Android, arquivos e processos."""

import html
import re
import shlex
import subprocess
import time
from collections import Counter

from comum.qoto import SemAparelho, esperar
from comum.relatorio import Reprovou

PASTA = "/sdcard/Download"


def adb(*partes, prazo=60, texto=True):
    try:
        r = subprocess.run(["adb", *partes], capture_output=True, timeout=prazo)
    except subprocess.TimeoutExpired as e:
        raise SemAparelho(f"adb {' '.join(partes)[:80]} sem resposta em {prazo} s") from e
    return r.stdout.decode("utf-8", "replace") if texto else r.stdout


def shell(comando, prazo=60):
    return adb("shell", comando + " 2>&1", prazo=prazo)


def raiz(comando, prazo=60):
    """Como administrador, só no emulador de testes. O resto roda como o usuário do `adb`: o Android
    recusa que o administrador passe a permissão de ler um arquivo para outro app."""
    return shell("su 0 sh -c " + shlex.quote(comando), prazo)


def versao():
    return int(shell("getprop ro.build.version.sdk").strip() or 0)


def capturar(arquivo):
    imagem = adb("exec-out", "screencap", "-p", texto=False)
    # A tela pode avisar algo em texto antes da imagem, em aparelho com mais de uma tela.
    inicio = imagem.find(b"\x89PNG")
    if inicio >= 0:
        arquivo.write_bytes(imagem[inicio:])


def tocar(x, y):
    shell(f"input tap {round(x)} {round(y)}")


def tecla(*nomes):
    shell(f"input keyevent {' '.join(nomes)}")


#: Quantas letras vão em cada `input text`. Ele dá a mesma hora a todas e espera uma por uma, e o Android joga fora
#: a tecla que passa de 10 segundos de idade. Com o teclado do emulador lento, um endereço inteiro passava.
PEDACO = 8


def teclar(comando):
    """Manda as teclas e diz quantas o Android jogou fora, pelo registro dele."""
    shell("log -t Provas teclas; " + comando)
    registro = adb("logcat", "-d", "-s", "Provas:I", "InputManager:W").rpartition("Provas")[2]
    return len(re.findall(r"Input event injection from pid \d+ failed", registro))


def digitar(texto, certo, no_campo, observacoes):
    """Digita e só volta com o campo como devia ficar, em `certo`. `no_campo()` diz como ele está.

    Tecla que o próprio Android recusou não é defeito do app: aí apaga e digita tudo de novo, até duas vezes, e
    conta em `observacoes`. Letra que some sem isso é defeito nosso, e reprova na hora."""
    for vez in range(3):
        falta = certo if vez else texto
        recusadas = teclar("; ".join(f"input text {shlex.quote(falta[i:i + PEDACO])}" for i in range(0, len(falta), PEDACO)))
        if esperar(lambda: no_campo() == certo, 8):
            return
        ficou = no_campo()
        if not recusadas:
            raise Reprovou(f"o campo devia ficar com “{certo}” e ficou com “{ficou}”, e o Android não recusou nenhuma tecla")
        observacoes.append(f"o Android recusou teclas ({recusadas}), e no campo ficou “{ficou}”")
        if vez < 2:
            tecla("MOVE_END", *["DEL"] * len(ficou or certo))
            if not esperar(lambda: no_campo() == "", 8):
                raise Reprovou(f"não consegui apagar o que ficou no campo: “{no_campo()}”")
            observacoes.append("digitei de novo")
    raise Reprovou(f"nas três vezes em que digitei “{certo}”, o Android recusou teclas")


def confirmar(observacoes):
    """O Enter. Se foi ele que o Android recusou, de novo."""
    for _ in range(3):
        if not teclar("input keyevent ENTER"):
            return
        observacoes.append("o Android recusou o Enter")
    raise Reprovou("o Android recusou o Enter três vezes")


def na_frente():
    """A tela que o Android diz estar ativa, como `pacote/.Tela`. O foco da janela às vezes mente."""
    achado = re.search(r"topResumedActivity=.*? u0 (\S+)", shell("dumpsys activity activities"))
    return achado[1].rstrip("}") if achado else ""


def avisos_por_cima():
    """Os programas de que o Android está avisando agora que pararam ou fecharam. O aviso cobre a tela e
    fica com os toques, e a tela ativa continua sendo a do app: `na_frente` não o vê."""
    return re.findall(r"Application (?:Not Responding|Error): ([\w.:]+)", shell("dumpsys window windows"))


def ocupacao(segundos=2):
    """Quanto dos processadores esteve em uso, de 0 a 1. `None` se o Android não deixar ver."""
    linhas = re.findall(r"^cpu +(\d.*)$", shell(f"head -1 /proc/stat; sleep {segundos}; head -1 /proc/stat"), re.M)
    if len(linhas) != 2:
        return None
    antes, depois = ([int(n) for n in linha.split()[:8]] for linha in linhas)
    gasto = [d - a for a, d in zip(antes, depois)]
    # O quarto e o quinto números são o tempo parado e o tempo à espera do disco.
    return 1 - (gasto[3] + gasto[4]) / max(1, sum(gasto))


# ------------------------------------------------------------------ telas do Android

def arvore():
    """O que o leitor de tela enxerga. Demora, então só para o que não é do app."""
    for _ in range(3):
        # Apaga antes: se o comando falhar, o arquivo velho enganaria a prova.
        xml = shell("rm -f /sdcard/tela.xml; uiautomator dump /sdcard/tela.xml >/dev/null 2>&1; cat /sdcard/tela.xml")
        if "<node" in xml:
            return xml
        time.sleep(0.5)
    return ""


def no_da_tela(xml, texto=None, codigo=None):
    """O meio do primeiro item com este texto, ou com este código interno (não muda com o idioma)."""
    for no in re.findall(r"<node [^>]*>", xml):
        serve = (
            re.search(r'(?:text|content-desc|hint)="[^"]*' + re.escape(texto), no) if texto
            else re.search(r'resource-id="[^"]*' + codigo + '"', no)
        )
        medida = re.search(r'bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"', no)
        if serve and medida:
            x1, y1, x2, y2 = map(int, medida.groups())
            if x2 > x1 and y2 > y1:
                return (x1 + x2) / 2, (y1 + y2) / 2
    return None


def campo_na_tela():
    """O que está escrito no campo de texto, ou `None` se não há um. Vazio, ele pode vir com o convite no lugar."""
    for no in re.findall(r"<node [^>]*>", arvore()):
        if 'class="android.widget.EditText"' in no:
            texto, convite = (html.unescape(achado[1]) if (achado := re.search(rf' {nome}="([^"]*)"', no)) else "" for nome in ("text", "hint"))
            return "" if texto == convite else texto
    return None


def tocar_na_tela(texto=None, codigo=None, prazo=15):
    onde = esperar(lambda: no_da_tela(arvore(), texto, codigo), prazo, 0.3)
    if onde:
        tocar(*onde)
    return onde is not None


# --------------------------------------------------------------------------- arquivos

def enviar(arquivo, nome=None):
    """Põe um arquivo em Downloads e devolve o endereço `content://` dele."""
    nome = nome or arquivo.name
    adb("push", str(arquivo), f"{PASTA}/{nome}", prazo=180)
    return na_colecao(nome)


def na_colecao(nome):
    shell("content call --uri content://media --method scan_volume --arg external_primary")

    def procurar():
        filtro = shlex.quote("_display_name=" + "'" + nome + "'")
        r = shell(f"content query --uri content://media/external/downloads --projection _id --where {filtro}")
        achado = re.search(r"_id=(\d+)", r)
        return achado and f"content://media/external/downloads/{achado[1]}"

    return esperar(procurar, 15, 0.4)


def soma(nome):
    achado = re.match(r"([0-9a-f]{64})\b", shell(f"sha256sum {shlex.quote(PASTA + '/' + nome)}").strip())
    return achado[1] if achado else ""


def em_downloads():
    """Pela pasta de verdade: a que os apps veem pode esconder o que ainda está pela metade."""
    return sorted(l for l in raiz("ls -a /data/media/0/Download").splitlines() if l not in (".", ".."))


def limpar_downloads():
    """O arquivo e a linha dele na lista do sistema, senão o próximo igual ganharia outro nome."""
    shell("content delete --uri content://media/external/downloads")
    shell(f"rm -rf {PASTA}/* {PASTA}/.pending-*")


def imagem_crua():
    """`(largura, pontos)`, com quatro bytes por ponto. Dispensa abrir PNG."""
    cru = adb("exec-out", "screencap", texto=False)
    largura, altura = int.from_bytes(cru[:4], "little"), int.from_bytes(cru[4:8], "little")
    return largura, cru[len(cru) - largura * altura * 4:]


def contraste(cores):
    """Entre o fundo, que é a cor mais comum, e as letras. A conta é a das regras de acessibilidade, de 1 a 21."""
    def luz(cor):
        r, g, b = (c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in (x / 255 for x in cor))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    fundo = luz(Counter(cores).most_common(1)[0][0])
    razoes = sorted((max(luz(c), fundo) + 0.05) / (min(luz(c), fundo) + 0.05) for c in cores)
    # As bordas das letras são misturas com o fundo; o miolo delas está no fim da lista.
    return razoes[int(len(razoes) * 0.97)]


def contraste_do_relogio(altura_da_barra):
    """O relógio do sistema fica na ponta esquerda da barra de cima."""
    largura, pontos = imagem_crua()
    cores = []
    for y in range(round(altura_da_barra * 0.35), round(altura_da_barra * 0.7)):
        for x in range(round(largura * 0.02), round(largura * 0.13)):
            i = (y * largura + x) * 4
            cores.append(tuple(pontos[i:i + 3]))
    return contraste(cores)


def brilho():
    """De 0 a 255, na média da tela."""
    _, pontos = imagem_crua()
    # Um ponto a cada 997 já basta.
    amostra = [pontos[i] + pontos[i + 1] + pontos[i + 2] for i in range(0, len(pontos) - 3, 4 * 997)]
    return sum(amostra) // (3 * max(1, len(amostra)))


def parte_da_tela(cor):
    """Quanto da tela tem esta cor, de 0 a 1. A folga cobre a compressão de uma foto e uma sombra leve por cima."""
    _, pontos = imagem_crua()
    amostra = range(0, len(pontos) - 3, 4 * 97)
    return sum(all(abs(pontos[i + c] - cor[c]) < 60 for c in range(3)) for i in amostra) / max(1, len(amostra))


def travadas(app):
    """Vezes em que o Android disse que o app parou de responder."""
    return [l.strip() for l in adb("logcat", "-d", "-b", "all", "-s", "ActivityManager:E").splitlines() if f"ANR in {app}" in l]


def quedas(app):
    """Quedas do próprio app. As das páginas ficam no nome do processo do sistema, e não contam."""
    texto = adb("logcat", "-d", "-b", "crash")
    java = re.findall(rf"FATAL EXCEPTION[^\n]*\n[^\n]*Process: {re.escape(app)},[^\n]*\n[^\n]*?: ([^\n]*)", texto)
    nativas = re.findall(rf">>> {re.escape(app)} <<<[^\n]*\n[^\n]*?(signal [^\n]*)", texto)
    return java + nativas
