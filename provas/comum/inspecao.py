"""Fala com um WebView pela inspeção do Chromium, a mesma que o Chrome usa em `chrome://inspect`.

Só a biblioteca do Python: o roteiro não instala nada no computador do GitHub.
"""

import base64
import http.client
import itertools
import json
import os
import socket
import struct
import threading
from urllib.parse import urlsplit


class ErroNaPagina(Exception):
    """O JavaScript pedido falhou dentro da página."""


class Desligou(Exception):
    """A página ou o app fechou, ou não respondeu a tempo."""


class SemResposta(Desligou):
    """A conversa continua aberta, e a resposta não veio a tempo."""


def alvos(porta, prazo=5):
    """As páginas abertas no app, com endereço e, no Android, posição na tela."""
    c = http.client.HTTPConnection("127.0.0.1", porta, timeout=prazo)
    try:
        c.request("GET", "/json/list")
        return json.loads(c.getresponse().read())
    except (OSError, ValueError, http.client.HTTPException) as e:
        raise Desligou(f"a inspeção não respondeu: {e}") from e
    finally:
        c.close()


class Sessao:
    """Uma conversa com uma página. Quem lê a rede é um fio próprio, para nenhum aviso ficar parado."""

    def __init__(self, url, prazo=10):
        partes = urlsplit(url)
        try:
            self._rede = socket.create_connection((partes.hostname, partes.port), timeout=prazo)
            self._sobra = self._cumprimentar(partes)
        except OSError as e:
            raise Desligou(f"não abriu a inspeção: {e}") from e
        self._rede.settimeout(None)
        self._numeros = itertools.count(1)
        self._trava = threading.Lock()
        self._esperas = {}
        self._ouvintes = {}
        self.aberta = True
        threading.Thread(target=self._ler, daemon=True).start()

    def _cumprimentar(self, partes):
        chave = base64.b64encode(os.urandom(16)).decode()
        # Sem `Origin`: com ele, o motor recusa a conversa.
        self._rede.sendall(
            f"GET {partes.path} HTTP/1.1\r\nHost: {partes.netloc}\r\nUpgrade: websocket\r\n"
            f"Connection: Upgrade\r\nSec-WebSocket-Key: {chave}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode()
        )
        recebido = b""
        while b"\r\n\r\n" not in recebido:
            pedaco = self._rede.recv(4096)
            if not pedaco:
                raise OSError("fechou no começo")
            recebido += pedaco
        cabeca, _, sobra = recebido.partition(b"\r\n\r\n")
        if b" 101 " not in cabeca.split(b"\r\n")[0]:
            raise OSError(cabeca[:80].decode("utf-8", "replace"))
        return sobra

    def _receber(self, quantos):
        while len(self._sobra) < quantos:
            pedaco = self._rede.recv(65536)
            if not pedaco:
                raise OSError("fechou")
            self._sobra += pedaco
        parte, self._sobra = self._sobra[:quantos], self._sobra[quantos:]
        return parte

    def _quadro(self):
        um, dois = self._receber(2)
        tamanho = dois & 0x7F
        if tamanho == 126:
            tamanho = struct.unpack(">H", self._receber(2))[0]
        elif tamanho == 127:
            tamanho = struct.unpack(">Q", self._receber(8))[0]
        return um & 0x80, um & 0x0F, self._receber(tamanho)

    def _enviar(self, tipo, dados):
        mascara = os.urandom(4)
        n = len(dados)
        cabeca = bytes([0x80 | tipo])
        if n < 126:
            cabeca += bytes([0x80 | n])
        elif n < 65536:
            cabeca += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            cabeca += bytes([0x80 | 127]) + struct.pack(">Q", n)
        repetida = (mascara * (n // 4 + 1))[:n]
        corpo = (int.from_bytes(dados) ^ int.from_bytes(repetida)).to_bytes(n) if n else b""
        with self._trava:
            try:
                self._rede.sendall(cabeca + mascara + corpo)
            except OSError as e:
                raise Desligou(str(e)) from e

    def _ler(self):
        inteira = b""
        try:
            while True:
                ultimo, tipo, parte = self._quadro()
                if tipo == 8:
                    break
                if tipo == 9:
                    self._enviar(10, parte)
                    continue
                if tipo == 10:
                    continue
                inteira += parte
                if ultimo:
                    self._entregar(json.loads(inteira))
                    inteira = b""
        except (OSError, Desligou, ValueError):
            pass
        self.aberta = False
        for espera in list(self._esperas.values()):
            espera["chegou"].set()

    def _entregar(self, recado):
        if "id" in recado:
            espera = self._esperas.get(recado["id"])
            if espera:
                espera["recado"] = recado
                espera["chegou"].set()
        else:
            ouvinte = self._ouvintes.get(recado.get("method"))
            if ouvinte:
                ouvinte(recado.get("params", {}))

    def ao(self, aviso, funcao):
        """`funcao` roda no fio que lê, então só pode usar `mandar`, nunca `pedir`."""
        self._ouvintes[aviso] = funcao

    def mandar(self, metodo, **dados):
        numero = next(self._numeros)
        self._enviar(1, json.dumps({"id": numero, "method": metodo, "params": dados}).encode())
        return numero

    def pedir(self, metodo, prazo=15, **dados):
        numero = next(self._numeros)
        espera = self._esperas[numero] = {"chegou": threading.Event()}
        try:
            if not self.aberta:
                raise Desligou("a página já tinha fechado")
            self._enviar(1, json.dumps({"id": numero, "method": metodo, "params": dados}).encode())
            espera["chegou"].wait(prazo)
        finally:
            del self._esperas[numero]
        recado = espera.get("recado")
        if recado is None:
            if self.aberta:
                raise SemResposta(f"{metodo} sem resposta em {prazo} s")
            raise Desligou("a página fechou no meio")
        if "error" in recado:
            raise ErroNaPagina(f"{metodo}: {recado['error'].get('message')}")
        return recado["result"]

    def avaliar(self, js, prazo=15, contexto=None):
        """O valor de uma expressão, esperando a promessa se for uma."""
        extra = {} if contexto is None else {"contextId": contexto}
        r = self.pedir("Runtime.evaluate", prazo, expression=js, returnByValue=True, awaitPromise=True, **extra)
        if "exceptionDetails" in r:
            d = r["exceptionDetails"]
            erro = d.get("exception", {})
            raise ErroNaPagina(str(erro.get("description") or erro.get("value") or d.get("text"))[:300])
        return r["result"].get("value")

    def no_quadro(self, parte_do_endereco):
        """Um lugar para rodar JavaScript dentro de um `<iframe>`, mesmo de outro site."""
        def procurar(no):
            if parte_do_endereco in no["frame"]["url"]:
                return no["frame"]["id"]
            return next((a for f in no.get("childFrames", []) if (a := procurar(f))), None)

        raiz = self.pedir("Page.getFrameTree")["frameTree"]
        achado = next((a for f in raiz.get("childFrames", []) if (a := procurar(f))), None)
        if achado is None:
            return None
        return self.pedir("Page.createIsolatedWorld", frameId=achado)["executionContextId"]

    def fechar(self):
        self.aberta = False
        try:
            self._rede.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        self._rede.close()
