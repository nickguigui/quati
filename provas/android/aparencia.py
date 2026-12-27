"""O tema na primeira pintura e o silencioso, que são assuntos do Android."""

import contextlib
import re

from comum.qoto import esperar
from comum.relatorio import controle, exigir
from comum.roteiro import APARENCIA, contar_sons, prova
from comum.servidor import A
from comum.uso import abrir_menu, faz_som, fechar_menu

from .aparelho import adb, na_frente, shell, tecla
from .qoto import TELA
from .uso import no_app, voltar_ao_app

# ------------------------------------------------------------------ primeira pintura

FOTOS = "/data/local/tmp/abrindo"


def abrir_fotografando(q, quantas=14):
    """Abre o app com o aparelho tirando fotos sem parar. Devolve a cor mais comum de cada uma e quanto da tela é dela."""
    shell(f"rm -rf {FOTOS}; mkdir -p {FOTOS}")
    # As duas coisas no mesmo comando: pela rede, a primeira foto chegaria tarde.
    shell(f"(for i in $(seq 10 {9 + quantas}); do screencap {FOTOS}/$i; done) & am start -n {TELA} >/dev/null; wait", prazo=120)
    vistas = []
    for nome in sorted(shell(f"ls {FOTOS}").split()):
        cru = adb("exec-out", "cat", f"{FOTOS}/{nome}", texto=False)
        largura, altura = int.from_bytes(cru[:4], "little"), int.from_bytes(cru[4:8], "little")
        pontos = cru[len(cru) - largura * altura * 4:]
        conta = {}
        for i in range(0, len(pontos) - 3, 4 * 997):
            cor = tuple(pontos[i:i + 3])
            conta[cor] = conta.get(cor, 0) + 1
        cor = max(conta, key=conta.get)
        vistas.append((cor, conta[cor] / sum(conta.values())))
    shell(f"rm -rf {FOTOS}")
    return vistas


def fundos(q):
    """As cores que enchem a tela enquanto o app abre: a do Android, antes da interface, e a da interface."""
    return q.tela.avaliar("""(() => {
      const tela = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      return [document.documentElement, document.body].map((e) => getComputedStyle(e).backgroundColor).map((cor) => {
        tela.clearRect(0, 0, 1, 1); tela.fillStyle = cor; tela.fillRect(0, 0, 1, 1);
        return [...tela.getImageData(0, 0, 1, 1).data];
      }).filter((c) => c[3] === 255).map((c) => c.slice(0, 3));
    })()""")


#: O fundo da janela antes da interface, em `values/colors.xml` e `values-night/colors.xml`.
JANELA = {"claro": (0xFF, 0xE8, 0xC4), "escuro": (0x54, 0x29, 0x1A)}


@prova(APARENCIA, "O app abre já no tema escolhido")
def abre_no_tema(q):
    """O aparelho está no contrário. Um quadro na cor errada, e a pessoa vê um clarão."""
    cores, contas = {}, []
    try:
        for tema in JANELA:
            q.mudar_config(tema=tema)
            cores[tema] = [*map(tuple, fundos(q)), JANELA[tema]]
        controle(not set(cores["claro"]) & set(cores["escuro"]), f"o claro e o escuro têm a mesma cor de fundo: {cores}")
        for tema, errado in (("escuro", "claro"), ("claro", "escuro")) * 2:
            q.tema_do_aparelho(tema == "claro")
            q.mudar_config(tema=tema)
            exigir(esperar(lambda: q.tela.avaliar("document.documentElement.dataset.tema") == tema, 5), f"o app não passou para o {tema}")
            q.cmd("abas_guardar", abas=[])
            q.matar()
            tecla("HOME")
            esperar(lambda: not no_app(), 6)
            vistas = abrir_fotografando(q)
            q.conectar()

            def parece(cor, lista):
                return any(all(abs(a - b) <= 6 for a, b in zip(cor, outra)) for outra in lista)
            certas = sum(quanto > 0.4 and parece(cor, cores[tema]) for cor, quanto in vistas)
            erradas = [(n, cor) for n, (cor, quanto) in enumerate(vistas) if quanto > 0.4 and parece(cor, cores[errado])]
            controle(certas, f"nenhuma das {len(vistas)} fotos pegou o app no {tema}: {vistas}")
            exigir(not erradas, f"o app escolhido no {tema} apareceu no {errado} ao abrir, nas fotos {erradas} de {len(vistas)}; cores certas: {cores[tema]}")
            contas.append(certas)
    finally:
        q.tema_do_aparelho()
        q.mudar_config(tema="sistema")
    return f"quatro aberturas, com o aparelho no contrário; {contas} fotos no tema certo e nenhuma no errado"


# ------------------------------------------------------------------------ silencioso

def toque_do_aparelho():
    """NORMAL, VIBRATE ou SILENT, como os apps veem."""
    achado = re.search(r"mode \(external\) = (\w+)", shell("dumpsys audio"))
    return achado[1] if achado else ""


def mudar_toque(modo):
    saida = shell(f"cmd audio set-ringer-mode {modo}")
    controle(esperar(lambda: toque_do_aparelho() == modo, 6, 0.3), f"o aparelho não passou para {modo}: está em {toque_do_aparelho()}; ele disse: {saida.strip()[:200]}")


@contextlib.contextmanager
def toque_de_volta():
    antes = toque_do_aparelho()
    controle(antes, "o Android não diz em que toque está")
    try:
        yield
    finally:
        shell(f"cmd audio set-ringer-mode {antes}")


@prova(APARENCIA, "No silencioso, o app não toca nada")
def silencioso(q):
    q.abrir(A + "/nada.html")

    def aviso_na_tela():
        """Quem abre os sons no silencioso lê por que nada toca."""
        q.menu("ajustes.titulo")
        q.tocar("button", "f.efeitos_sonoros.nome")
        exigir(q.achar("switch", "sons.ligar"), "a tela dos sons não abriu")
        tem = q.texto("sons.silencioso") in q.tela.avaliar("document.body.innerText")
        for titulo in ("f.efeitos_sonoros.nome", "ajustes.titulo"):
            q.recuar()
            exigir(esperar(lambda: not q.ha("heading", titulo), 6), f"a tela “{q.texto(titulo)}” não fechou")
        return tem

    def conferir(quando, mudo):
        abrir_menu(q)
        tocou = faz_som(q)
        fechar_menu(q)
        exigir(tocou is not mudo, f"{quando}: abrir o menu {'tocou' if tocou else 'não tocou'}")
        exigir(aviso_na_tela() is mudo, f"{quando}: a tela dos sons {'não ' if mudo else ''}avisa que o aparelho está no silencioso")

    def por_fora(modo):
        """A pessoa muda o toque com o app atrás, e volta a ele."""
        tecla("HOME")
        exigir(esperar(lambda: not no_app(), 8), f"o app não foi para trás: na frente está {na_frente()}")
        mudar_toque(modo)
        voltar_ao_app(q)

    with toque_de_volta():
        try:
            mudar_toque("NORMAL")
            q.cmd("funcao_ligar", id="efeitos_sonoros", ligada=True)
            q.mudar_config()
            contar_sons(q)
            conferir("no toque normal", False)
            for modo in ("VIBRATE", "SILENT"):
                desde = q.marca()
                mudar_toque(modo)
                exigir(q.aviso("silencioso", desde, 6, ligado=True), f"com o app na frente, o aparelho foi para {modo}, e o motor não avisou")
                conferir(f"{modo}, mudado com o app na frente", True)
                desde = q.marca()
                mudar_toque("NORMAL")
                exigir(q.aviso("silencioso", desde, 6, ligado=False), "com o app na frente, o aparelho voltou ao normal, e o motor não avisou")
                conferir(f"NORMAL depois de {modo}", False)
            por_fora("SILENT")
            conferir("SILENT, mudado com o app atrás", True)
            por_fora("NORMAL")
            conferir("NORMAL, mudado com o app atrás", False)
            # E quem abre o app já no silencioso.
            mudar_toque("VIBRATE")
            q.matar()
            q.abrir_app()
            contar_sons(q)
            conferir("app aberto já no VIBRATE", True)
            desde = q.marca()
            mudar_toque("NORMAL")
            exigir(q.aviso("silencioso", desde, 6, ligado=False), "aberto no VIBRATE, o app não soube que o aparelho voltou ao normal")
            conferir("NORMAL, depois de abrir no VIBRATE", False)
            sem_audio = q.tela.avaliar("window.__semSaida === true")
        finally:
            q.cmd("funcao_ligar", id="efeitos_sonoros", ligada=False)
            q.reabrir()
    return "vibrando e mudo, com o app na frente, atrás e fechado; no normal, volta a tocar" + ("; sem saída de áudio aqui, contei as ordens de tocar" if sem_audio else "")
