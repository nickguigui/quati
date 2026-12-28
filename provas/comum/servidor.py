"""Os sites de mentira, bons e hostis, que as provas abrem.

No aparelho, `localhost` e `127.0.0.1` chegam aqui por `adb reverse`. São a mesma máquina, mas para o
motor são dois sites diferentes, cada um com seus cookies.
"""

import hashlib
import json
import random
import ssl
import shutil
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode, urlsplit

PAGINAS = Path(__file__).resolve().parent.parent / "paginas"
PORTA = 8099
PORTA_RUIM = 8443
A = f"http://localhost:{PORTA}"
B = f"http://127.0.0.1:{PORTA}"
#: Certificado que ninguém assinou. Nunca pode abrir.
RUIM = f"https://localhost:{PORTA_RUIM}"

TIPOS = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
    ".png": "image/png", ".json": "application/json", ".webm": "video/webm", ".woff2": "font/woff2",
}


def conteudo(nome, tamanho):
    """Bytes que parecem sorteados, mas são sempre os mesmos para o mesmo nome."""
    return random.Random(nome).randbytes(tamanho)


def resumo(dados):
    return hashlib.sha256(dados).hexdigest()


PEQUENO = conteudo("pequeno", 40_000)
GRANDE = conteudo("grande", 50 * 1024 * 1024)
PRIVADO = conteudo("privado", 12_345)


class Servidor:
    def __init__(self, pasta):
        self.pedidos = []
        #: O que as páginas contaram, por nome.
        self.recados = {}
        self.anexos = {}
        self.nomes = {}
        self.pedidos_ruins = []
        self.contatos_ruins = 0
        self._vezes = {}
        self._novidade = threading.Condition()
        self._ligar(PORTA, self._bom())
        self._ligar(PORTA_RUIM, self._ruim(), self._certificado(pasta))

    # ------------------------------------------------------------- para o roteiro

    def chegou(self, filtro, prazo=10, desde=0):
        """O primeiro pedido que passa no filtro, ou `None`."""
        return self._esperar(lambda: next((p for p in self.pedidos[desde:] if filtro(p)), None), prazo)

    def recebidos(self, desde):
        """Os endereços pedidos desde ali, para a reprovação dizer o que veio no lugar do certo."""
        return [p["caminho"] + ("?" + urlencode(p["dados"]) if p["dados"] else "") for p in self.pedidos[desde:]] or "nada"

    def recado(self, nome, prazo=15):
        return self._esperar(lambda: self.recados.get(nome), prazo)

    def _esperar(self, pergunta, prazo):
        fim = time.monotonic() + prazo
        with self._novidade:
            while True:
                achado = pergunta()
                falta = fim - time.monotonic()
                if achado is not None or falta <= 0:
                    return achado
                self._novidade.wait(falta)

    # --------------------------------------------------------------------- montagem

    def _ligar(self, porta, atende, certificado=None):
        class Porta(ThreadingHTTPServer):
            daemon_threads = True

            def handle_error(self, *_):
                """Cliente que desiste no meio é o normal aqui."""

        s = Porta(("127.0.0.1", porta), atende)
        if certificado:
            contexto = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            contexto.load_cert_chain(certificado)
            # O aperto de mão fica para o fio de cada conexão: um cliente parado não segura os outros.
            s.socket = contexto.wrap_socket(s.socket, server_side=True, do_handshake_on_connect=False)
        threading.Thread(target=s.serve_forever, daemon=True).start()

    @staticmethod
    def _certificado(pasta):
        """Feito na hora e jogado fora com a pasta: nenhuma chave entra no Git."""
        arquivo = Path(pasta) / "certificado-ruim.pem"
        # No Windows do GitHub ele vem com o Git, fora da lista de programas.
        openssl = shutil.which("openssl") or r"C:\Program Files\Git\usr\bin\openssl.exe"
        subprocess.run(
            [openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost",
             "-addext", "subjectAltName=DNS:localhost", "-keyout", str(arquivo) + ".chave", "-out", str(arquivo) + ".cert"],
            check=True, capture_output=True,
        )
        arquivo.write_text(Path(str(arquivo) + ".chave").read_text() + Path(str(arquivo) + ".cert").read_text())
        return arquivo

    def _ruim(dono):
        class Atende(BaseHTTPRequestHandler):
            def setup(self):
                dono.contatos_ruins += 1
                super().setup()

            def do_GET(self):
                # Só chega aqui quem aceitou o certificado.
                dono.pedidos_ruins.append(self.path)
                corpo = b"<h1>SEGREDO DO CERTIFICADO RUIM</h1>"
                self.send_response(200)
                self.send_header("Content-Type", "text/html")
                self.send_header("Content-Length", str(len(corpo)))
                self.end_headers()
                self.wfile.write(corpo)

            def log_message(self, *_):
                pass

        return Atende

    def _bom(dono):
        class Atende(BaseHTTPRequestHandler):
            def anotar(self):
                partes = urlsplit(self.path)
                self.dados = {n: v[-1] for n, v in parse_qs(partes.query).items()}
                with dono._novidade:
                    dono.pedidos.append({
                        "metodo": self.command, "maquina": self.headers.get("Host", ""), "caminho": partes.path, "dados": self.dados,
                        "cabecalhos": {n.lower(): v for n, v in self.headers.items()}, "quando": time.time(),
                    })
                    dono._novidade.notify_all()
                return partes

            def do_GET(self):
                partes = self.anotar()
                with dono._novidade:
                    vez = dono._vezes[self.path] = dono._vezes.get(self.path, 0) + 1
                rota = getattr(self, "rota_" + partes.path.strip("/").split("/")[0].replace("-", "_"), None)
                if rota:
                    return rota(vez)
                arquivo = (PAGINAS / partes.path.lstrip("/")).resolve()
                if not arquivo.is_relative_to(PAGINAS) or not arquivo.is_file():
                    return self.responder(404, "text/html; charset=utf-8", "<title>404</title>não existe".encode())
                self.responder(200, TIPOS.get(arquivo.suffix, "application/octet-stream"), arquivo.read_bytes())

            def do_POST(self):
                self.anotar()
                corpo = self.rfile.read(int(self.headers.get("Content-Length", 0)))
                if self.path.startswith("/recado/"):
                    with dono._novidade:
                        dono.recados[self.path.removeprefix("/recado/")] = json.loads(corpo)
                        dono._novidade.notify_all()
                self.responder(200, "text/plain", b"ok")

            def do_OPTIONS(self):
                self.responder(200, "text/plain", b"")

            def responder(self, codigo, tipo, corpo, **cabecalhos):
                self.send_response(codigo)
                self.send_header("Content-Type", tipo)
                self.send_header("Content-Length", str(len(corpo)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Headers", "*")
                for nome, valor in cabecalhos.items():
                    self.send_header(nome.replace("_", "-"), valor)
                self.end_headers()
                self.wfile.write(corpo)

            # ------------------------------------------------------------- downloads

            def anexo(self, corpo, nome):
                self.responder(200, "application/octet-stream", corpo, Content_Disposition=f'attachment; filename="{nome}"')

            def rota_pequeno(self, _):
                self.anexo(PEQUENO, self.dados.get("nome", "pequeno.bin"))

            def rota_anexo(self, _):
                """Qualquer letra no nome, como um servidor mal-intencionado mandaria."""
                nome = self.dados["nome"]
                self.responder(200, "application/octet-stream", dono.anexos.get(nome, PEQUENO),
                               Content_Disposition=f"attachment; filename*=UTF-8''{quote(nome, safe='')}")

            def rota_acento(self, _):
                """O mesmo nome nas três escritas que os servidores usam."""
                nome, como = dono.nomes[self.dados["chave"]], self.dados["como"]
                valor = {
                    # O Python só manda latin-1 em cabeçalho, então os bytes de UTF-8 vão disfarçados.
                    "utf-8": f'filename="{nome.encode().decode("latin-1")}"',
                    "latin-1": f'filename="{nome}"',
                    "filename*": f"filename*=UTF-8''{quote(nome, safe='')}",
                }[como]
                self.responder(200, "application/octet-stream", PEQUENO, Content_Disposition=f"attachment; {valor}")

            def rota_vazio(self, _):
                self.responder(404, "text/html", b"")

            def rota_grande(self, _):
                self.anexo(GRANDE, self.dados.get("nome", "grande.bin"))

            def rota_lento(self, _):
                """Os mesmos 50 MB, em um ritmo que dá tempo de cancelar. `passo` muda o ritmo, em segundos por pedaço, e
                `para` é o byte em que o servidor emudece sem desligar."""
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(len(GRANDE)))
                self.send_header("Content-Disposition", f'attachment; filename="{self.dados.get("nome", "lento.bin")}"')
                self.end_headers()
                for i in range(0, len(GRANDE), 256 * 1024):
                    if i >= int(self.dados.get("para", len(GRANDE))):
                        return time.sleep(120)
                    self.wfile.write(GRANDE[i:i + 256 * 1024])
                    time.sleep(float(self.dados.get("passo", 0.1)))

            def rota_sem_pagina(self, _):
                """Demora, e responde que não há nada para mostrar: a página de antes fica onde está."""
                time.sleep(float(self.dados.get("espera", 0)))
                self.send_response(204)
                self.end_headers()

            def rota_entrar(self, _):
                self.responder(200, "text/html; charset=utf-8", "<title>Entrou</title>dentro".encode(),
                               Set_Cookie="sessao=certa; HttpOnly; Path=/; Max-Age=9999")

            def rota_privado(self, _):
                if "sessao=certa" in self.headers.get("Cookie", ""):
                    return self.anexo(PRIVADO, self.dados.get("nome", "privado.bin"))
                self.responder(200, "text/html; charset=utf-8", "<title>Login</title>Digite a senha".encode())

            def rota_marcar(self, _):
                """Dá um cookie com o nome e o valor pedidos."""
                nome, valor = self.dados["nome"], self.dados["valor"]
                self.responder(200, "text/html; charset=utf-8", b"<title>Marcado</title>ok",
                               Set_Cookie=f"{nome}={valor}; HttpOnly; Path=/; Max-Age=9999")

            def rota_desvia(self, vez):
                """Quem baixa de verdade é mandado para outro site. Com `antes`, o primeiro pedido não é dele: é o do
                motor, que recebe um arquivo e conta o endereço a quem vai baixar."""
                if vez == 1 and "antes" in self.dados:
                    return self.anexo(b"primeiro", "desvio.bin")
                self.responder(302, "text/plain", b"", Location=f"{B}/pequeno?nome={self.dados['nome']}&desvio=sim",
                               Set_Cookie="passo=a; HttpOnly; Path=/")

            def rota_rigida(self, _):
                corpo = (PAGINAS / "arquivos.html").read_bytes()
                self.responder(200, "text/html; charset=utf-8", corpo, Content_Security_Policy="connect-src 'none'")

            def log_message(self, *_):
                pass

        return Atende
