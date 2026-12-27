"""O Windows visto de fora: mouse, teclado, janelas, processos, registro e arquivos."""

import base64
import contextlib
import ctypes
import json
import subprocess
import time
import winreg
from ctypes import wintypes

from comum.qoto import SemAparelho, esperar

user32 = ctypes.WinDLL("user32", use_last_error=True)
gdi32 = ctypes.WinDLL("gdi32")
shlwapi = ctypes.WinDLL("shlwapi")
shell32 = ctypes.WinDLL("shell32")
ole32 = ctypes.WinDLL("ole32")

user32.VkKeyScanW.argtypes = [wintypes.WCHAR]
user32.VkKeyScanW.restype = ctypes.c_short
user32.GetForegroundWindow.restype = wintypes.HWND
user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, *[ctypes.c_int] * 4, wintypes.UINT]
user32.SetProcessDpiAwarenessContext.argtypes = [ctypes.c_void_p]
user32.GetDC.argtypes, user32.GetDC.restype = [wintypes.HWND], wintypes.HDC
user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
gdi32.GetPixel.argtypes, gdi32.GetPixel.restype = [wintypes.HDC, ctypes.c_int, ctypes.c_int], wintypes.COLORREF
shell32.SHAssocEnumHandlers.argtypes = [wintypes.LPCWSTR, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)]
ole32.CoTaskMemFree.argtypes = [ctypes.c_void_p]
JANELA = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

# Sem isto, o Windows mentiria as posições em tela com escala.
user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))

SHIFT, CTRL, ALT, ENTER, ESC, ESPACO = 0x10, 0x11, 0x12, 0x0D, 0x1B, 0x20
PAGINA_CIMA, PAGINA_BAIXO = 0x21, 0x22


def powershell(comando, prazo=60):
    """O texto que o comando escreveu. Vai codificado para não brigar com aspas."""
    preparo = "$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; "
    codigo = base64.b64encode((preparo + comando).encode("utf-16-le")).decode()
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-EncodedCommand", codigo], capture_output=True, timeout=prazo)
    except subprocess.TimeoutExpired as e:
        raise SemAparelho(f"o PowerShell não respondeu em {prazo} s: {comando[:80]}") from e
    return r.stdout.decode("utf-8", "replace")


# ------------------------------------------------------------------ mouse e teclado

def clicar(x, y):
    """Pelo sistema, e não pela inspeção: o app pergunta ao Windows se o botão desceu."""
    user32.SetCursorPos(round(x), round(y))
    time.sleep(0.05)
    user32.mouse_event(0x0002, 0, 0, 0, 0)
    time.sleep(0.03)
    user32.mouse_event(0x0004, 0, 0, 0, 0)


def girar(x, y, voltas):
    """A roda do mouse, com o ponteiro ali. Voltas negativas descem a página."""
    user32.SetCursorPos(round(x), round(y))
    time.sleep(0.05)
    for _ in range(abs(voltas)):
        user32.mouse_event(0x0800, 0, 0, 120 if voltas > 0 else -120 & 0xFFFFFFFF, 0)
        time.sleep(0.05)


def tecla(codigo):
    user32.keybd_event(codigo, 0, 0, 0)
    user32.keybd_event(codigo, 0, 2, 0)


def digitar(texto):
    for letra in texto:
        if letra == "\n":
            tecla(ENTER)
            continue
        achada = user32.VkKeyScanW(letra)
        if achada == -1:
            raise ValueError(f"este teclado não tem {letra!r}")
        com_shift = achada >> 8 & 1
        if com_shift:
            user32.keybd_event(SHIFT, 0, 0, 0)
        tecla(achada & 0xFF)
        if com_shift:
            user32.keybd_event(SHIFT, 0, 2, 0)
        time.sleep(0.005)


def copiar(texto):
    powershell("Set-Clipboard -Value '" + texto.replace("'", "''") + "'")


def colar(texto):
    """Para o que o teclado americano da máquina não escreve, como acento."""
    copiar(texto)
    user32.keybd_event(CTRL, 0, 0, 0)
    tecla(ord("V"))
    user32.keybd_event(CTRL, 0, 2, 0)


# -------------------------------------------------------------------------- janelas

def _texto(funcao, janela):
    letras = ctypes.create_unicode_buffer(256)
    funcao(janela, letras, 256)
    return letras.value


def classe(janela):
    return _texto(user32.GetClassNameW, janela)


def dono(janela):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(janela, ctypes.byref(pid))
    return pid.value


def todas_as_janelas():
    """As de primeiro nível, visíveis."""
    achadas = []

    def ver(janela, _):
        if user32.IsWindowVisible(janela):
            achadas.append(janela)
        return True
    user32.EnumWindows(JANELA(ver), 0)
    return achadas


def janelas(pid):
    return [j for j in todas_as_janelas() if dono(j) == pid]


def filhas(janela):
    achadas = []

    def ver(filha, _):
        achadas.append(filha)
        return True
    user32.EnumChildWindows(janela, JANELA(ver), 0)
    return achadas


def retangulo(janela):
    r = wintypes.RECT()
    user32.GetWindowRect(janela, ctypes.byref(r))
    return r.left, r.top, r.right, r.bottom


def conteudo(janela):
    """Onde começa a parte de dentro da janela, na tela, e o tamanho dela."""
    r, p = wintypes.RECT(), wintypes.POINT(0, 0)
    user32.GetClientRect(janela, ctypes.byref(r))
    user32.ClientToScreen(janela, ctypes.byref(p))
    return p.x, p.y, r.right, r.bottom


def frente():
    return user32.GetForegroundWindow()


def levantar(janela):
    """Por cima de tudo, para o clique cair nela, e com o teclado."""
    user32.SetWindowPos(janela, -1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)
    if frente() != janela:
        # O Windows só deixa trocar a janela da frente logo depois de uma tecla.
        tecla(ALT)
        user32.SetForegroundWindow(janela)
    return esperar(lambda: frente() == janela, 3)


def area_livre():
    """A tela sem a barra de tarefas, como `(esquerda, cima, direita, baixo)`."""
    livre = wintypes.RECT()
    user32.SystemParametersInfoW(0x0030, 0, ctypes.byref(livre), 0)
    return livre.left, livre.top, livre.right, livre.bottom


def acomodar(janela, largura, altura):
    """No canto da tela e inteira dentro dela: a do GitHub é menor que a janela do app."""
    x, y, direita, baixo = area_livre()
    user32.SetWindowPos(janela, -1, x, y, min(largura, direita - x), min(altura, baixo - y), 0x0040)


TEMA = r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"


def tema(claro):
    """A troca de cor em Configurações do Windows: a anotação e, depois, o aviso a todas as janelas."""
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, TEMA) as chave:
        winreg.SetValueEx(chave, "AppsUseLightTheme", 0, winreg.REG_DWORD, claro)
    # 0x1A é WM_SETTINGCHANGE. Uma janela travada não segura as outras por mais de um segundo.
    user32.SendMessageTimeoutW(0xFFFF, 0x1A, 0, ctypes.c_wchar_p("ImmersiveColorSet"), 0x0002, 1000, None)


def minimizar(janela):
    user32.ShowWindow(janela, 6)


def restaurar(janela):
    user32.ShowWindow(janela, 9)


def minimizada(janela):
    return bool(user32.IsIconic(janela))


def fechar_janela(janela):
    """O mesmo que clicar no X."""
    user32.PostMessageW(janela, 0x0010, 0, 0)


def cor(x, y):
    """A cor de um ponto da tela, como a pessoa o vê: vermelho, verde e azul."""
    tela = user32.GetDC(None)
    try:
        ponto = gdi32.GetPixel(tela, x, y)
    finally:
        user32.ReleaseDC(None, tela)
    return ponto & 255, ponto >> 8 & 255, ponto >> 16 & 255


def capturar(arquivo):
    powershell(f"""Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$t = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$b = New-Object System.Drawing.Bitmap $t.Width, $t.Height
$g = [System.Drawing.Graphics]::FromImage($b)
$g.CopyFromScreen($t.Location, [System.Drawing.Point]::Empty, $t.Size)
$b.Save('{str(arquivo.resolve()).replace("'", "''")}')""")


# ----------------------------------------------------------------------- processos

def processos():
    """`{pid: {nome, pai, linha, mb}}` de tudo que está aberto."""
    texto = powershell("Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CommandLine, PrivatePageCount | ConvertTo-Json -Compress")
    return {
        p["ProcessId"]: {"nome": p["Name"], "pai": p["ParentProcessId"], "linha": p["CommandLine"] or "", "mb": (p["PrivatePageCount"] or 0) >> 20}
        for p in json.loads(texto or "[]")
    }


def matar(pid, com_filhos=True):
    subprocess.run(["taskkill", "/F", *(["/T"] if com_filhos else []), "/PID", str(pid)], capture_output=True, timeout=30)


def matar_todos(programa):
    subprocess.run(["taskkill", "/F", "/T", "/IM", programa], capture_output=True, timeout=30)


# ------------------------------------------------------------- quem abre cada arquivo

PROGRAMA, TIPO_REGISTRADO = 2, 20


def quem_abre(o_que, parte=PROGRAMA):
    """O programa, ou o tipo registrado, que o Windows usa para uma extensão ou para outro tipo."""
    tamanho = wintypes.DWORD(1024)
    letras = ctypes.create_unicode_buffer(1024)
    if shlwapi.AssocQueryStringW(0, parte, o_que, None, letras, ctypes.byref(tamanho)):
        return ""
    return letras.value


def _metodo(objeto, posicao, *tipos):
    """Um método de um objeto do Windows, pela posição dele na tabela."""
    tabela = ctypes.cast(ctypes.cast(objeto, ctypes.POINTER(ctypes.c_void_p))[0], ctypes.POINTER(ctypes.c_void_p))
    funcao = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, *tipos)(tabela[posicao])
    return lambda *dados: funcao(objeto, *dados)


def abrir_com(extensao):
    """Os nomes que o "Abrir com" do Windows mostra para uma extensão."""
    ole32.CoInitialize(None)
    lista, nomes = ctypes.c_void_p(), []
    if shell32.SHAssocEnumHandlers(extensao, 0, ctypes.byref(lista)):
        raise SemAparelho(f"o Windows não listou quem abre {extensao}")
    proximo = _metodo(lista, 3, wintypes.ULONG, ctypes.POINTER(ctypes.c_void_p), ctypes.POINTER(wintypes.ULONG))
    while True:
        item, vieram = ctypes.c_void_p(), wintypes.ULONG()
        if proximo(1, ctypes.byref(item), ctypes.byref(vieram)) or not vieram.value:
            break
        nome = ctypes.c_wchar_p()
        if _metodo(item, 4, ctypes.POINTER(ctypes.c_wchar_p))(ctypes.byref(nome)) == 0:
            nomes.append(nome.value)
            ole32.CoTaskMemFree(nome)
        _metodo(item, 2)()
    _metodo(lista, 2)()
    return nomes


ARGUMENTOS = r"SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments"


def argumentos_do_motor(programa, argumentos):
    """O que o WebView2 soma aos argumentos que `programa` passa, em todo este computador. `None` tira.

    No GitHub tudo roda como administrador, e aí o motor ignora de propósito a variável de ambiente e o
    registro do usuário. Só esta política vale:
    https://learn.microsoft.com/microsoft-edge/webview2/concepts/security
    """
    with winreg.CreateKey(winreg.HKEY_LOCAL_MACHINE, ARGUMENTOS) as chave:
        if argumentos:
            winreg.SetValueEx(chave, programa, 0, winreg.REG_SZ, argumentos)
        else:
            with contextlib.suppress(FileNotFoundError):  # o roteiro pode ter parado antes de escrever
                winreg.DeleteValue(chave, programa)


def administrador():
    return bool(shell32.IsUserAnAdmin())


def ler_registro(chave, nome="", sem=None):
    """Só na parte do usuário, que é onde o app escreve."""
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, chave) as aberta:
            return winreg.QueryValueEx(aberta, nome)[0]
    except OSError:
        return sem


def ramo(chave):
    """Tudo que há em uma chave e nas de dentro dela. `None` se ela não existe."""
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, chave) as aberta:
            quantas, quantos, _ = winreg.QueryInfoKey(aberta)
            valores = sorted(map(str, (winreg.EnumValue(aberta, i) for i in range(quantos))))
            return valores, {nome: ramo(rf"{chave}\{nome}") for nome in sorted(winreg.EnumKey(aberta, i) for i in range(quantas))}
    except OSError:
        return None
