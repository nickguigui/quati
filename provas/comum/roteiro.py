"""A lista das provas e as peças que várias delas usam."""

import base64
import json
import struct
import zipfile
import zlib

from .qoto import esperar
from .relatorio import exigir
from .servidor import A, PAGINAS

S, U, W = "android-16-seguranca", "android-16-uso", "windows"
BARRA, APARENCIA, VIDRO = "android-16-barra", "android-16-aparencia", "android-16-vidro"
PROVAS = {}


def prova(*partes_e_nome, opcional=False):
    """As partes em que a prova roda e, por último, o nome dela. `opcional`: conta se reprovar, mas
    pode "não dar", como o que depende da internet."""
    *partes, nome = partes_e_nome

    def guardar(funcao):
        for parte in partes:
            PROVAS.setdefault(parte, []).append((nome, funcao, opcional))
        return funcao
    return guardar


# ------------------------------------------------------------------------- páginas

def segura(q, maquina="example.com", **opcoes):
    """Uma página boa em `https://`, sem depender da internet: quem responde é a inspeção.

    `example.com` existe e é da IANA. Se a inspeção não pegar o pedido, abre a página de lá, e a prova
    vale igual, porque o que ela pede é o roteiro que manda.
    """
    site = q.abrir(A + "/nada.html", **opcoes)
    responder_por(site, maquina)
    site.ir(f"https://{maquina}/")
    onde = site.avaliar("location.origin")
    exigir(onde == f"https://{maquina}", f"a página segura de teste não abriu: {onde}")
    return site


def responder_por(site, maquina):
    corpo = base64.b64encode((PAGINAS / "nada.html").read_bytes()).decode()
    site.sessao.ao("Fetch.requestPaused", lambda p: site.sessao.mandar(
        "Fetch.fulfillRequest", requestId=p["requestId"], responseCode=200, body=corpo,
        responseHeaders=[{"name": "Content-Type", "value": "text/html; charset=utf-8"}]))
    site.sessao.pedir("Fetch.enable", patterns=[{"urlPattern": f"https://{maquina}/*"}])


PEDIR = {
    "camera": "navigator.mediaDevices.getUserMedia({ video: true })",
    "microfone": "navigator.mediaDevices.getUserMedia({ audio: true })",
    "cameraMicrofone": "navigator.mediaDevices.getUserMedia({ audio: true, video: true })",
    "local": "new Promise((ok, nao) => navigator.geolocation.getCurrentPosition(ok, nao, { timeout: 8000 }))",
}


def pedir_permissao(avaliar, especie, chave, espera=0):
    """Pede e anota a resposta em `window.respostas`, sem segurar o roteiro."""
    avaliar(f"""(() => {{
      const r = (window.respostas ??= {{}});
      delete r[{json.dumps(chave)}];
      setTimeout(async () => {{
        try {{
          const algo = await {PEDIR[especie]};
          algo?.getTracks?.().forEach((t) => t.stop());
          r[{json.dumps(chave)}] = 'liberado';
        }} catch (e) {{
          // Na localização, 1 é "a pessoa não deixou". No resto, é o nome do erro.
          r[{json.dumps(chave)}] = e.code === 1 ? 'NotAllowedError' : e.name || 'erro ' + e.code;
        }}
      }}, {espera});
    }})()""")


def resposta(avaliar, chave, prazo=10):
    return esperar(lambda: avaliar(f"window.respostas?.[{json.dumps(chave)}] ?? null"), prazo)


# ---------------------------------------------------------------------------- sons

def contar_sons(q):
    """Conta cada som que o app manda tocar, com a duração, e guarda a saída de áudio que ele abre."""
    q.tela.avaliar("""(() => {
      if (window.__mesas) return;
      const Comum = AudioContext, tocar = AudioBufferSourceNode.prototype.start;
      window.__mesas = []; window.__sons = 0; window.__tocados = [];
      window.AudioContext = class extends Comum {
        constructor(...a) { super(...a); __mesas.push(this); }
        get state() { return window.__semSaida && super.state === 'suspended' ? 'running' : super.state; }
      };
      AudioBufferSourceNode.prototype.start = function (...a) { __sons++; __tocados.push(this.buffer?.duration ?? 0); return tocar.apply(this, a); };
    })()""")


def sons(q):
    return q.tela.avaliar("window.__sons")


def saida_de_som(q):
    """A saída que o app tem aberta: `running`, `suspended` ou nenhuma. Em uma máquina sem áudio ela nunca começa,
    e então a conta passa a ser das ordens de tocar."""
    return q.tela.avaliar("__mesas.map((m) => m.state).find((s) => s !== 'closed') ?? null")


def esperar_saida(q):
    """Depois de um toque, a saída de áudio leva um instante para começar. Diz se a máquina tem uma."""
    if esperar(lambda: saida_de_som(q) == "running", 4):
        return True
    q.tela.avaliar("void (window.__semSaida = true)")
    return False


# ------------------------------------------------------------------------ arquivos

def png(largura, altura, pontos):
    """Um PNG a partir dos pontos, com três bytes cada."""
    def parte(nome, dados):
        return struct.pack(">I", len(dados)) + nome + dados + struct.pack(">I", zlib.crc32(nome + dados))
    linhas = b"".join(b"\0" + pontos[i:i + largura * 3] for i in range(0, largura * altura * 3, largura * 3))
    return (b"\x89PNG\r\n\x1a\n" + parte(b"IHDR", struct.pack(">IIBBBBB", largura, altura, 8, 2, 0, 0, 0))
            + parte(b"IDAT", zlib.compress(linhas)) + parte(b"IEND", b""))


def figura(cor=(200, 90, 20), lado=96):
    """Um PNG de uma cor só."""
    return png(lado, lado, bytes(cor) * lado * lado)


def montar_zip(destino):
    """O site da pessoa: subpasta, nomes com espaço, acento e `#`, imagem, fonte e módulo."""
    raiz = PAGINAS / "local"
    fonte = PAGINAS.parents[1] / "interface" / "src" / "estilos" / "fontes" / "onest-latino.woff2"
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
        for arquivo in sorted(p for p in raiz.rglob("*") if p.is_file()):
            z.write(arquivo, arquivo.relative_to(raiz).as_posix())
        z.writestr("figura.png", figura())
        z.writestr("sub pasta ção/figura #2.png", figura((20, 90, 200)))
        z.write(fonte, "fonte.woff2")
    return destino


class Preparados:
    """Os arquivos da pessoa que as provas abrem. Cada sistema diz em que lugar eles ficam."""

    def __init__(self, pasta):
        self.pasta, self.prontos = pasta, {}

    def criar(self, nome, criar):
        arquivo = self.pasta / nome
        criar(arquivo)
        return arquivo

    def site(self):
        return self.endereco("site de prova.zip", montar_zip)

    def simples(self):
        return self.endereco("outro arquivo.html", lambda a: a.write_bytes((PAGINAS / "simples.html").read_bytes()))
