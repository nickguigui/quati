"""O que só existe no Windows, ou que lá se prova de outro jeito."""

import json
import os
import secrets
import subprocess
import time
import winreg
from pathlib import Path
from urllib.parse import quote

from comum.qoto import esperar
from comum.relatorio import NaoDeu, controle, exigir
from comum.roteiro import W, pedir_permissao, prova, resposta, segura
from comum.seguranca import link, nega
from comum.servidor import A, B, GRANDE, PEQUENO, resumo
from comum.uso import acabou, baixar, sobra

from . import maquina
from .documentos import ao_clicar
from .maquina import ler_registro
from .qoto import APP, BANCO, DOWNLOADS, PASTA

NOME = "Qoto Teste"
TIPO = APP + ".arquivo"
CLASSES = r"Software\Classes"
ESQUEMA = "qotoprova"


def saiu(programa, prazo=30):
    """Com que código um segundo Qoto terminou. `None` se ele ficou aberto."""
    try:
        return programa.wait(prazo)
    except subprocess.TimeoutExpired:
        maquina.matar(programa.pid)
        return None


# ------------------------------------------------------- instalador e "Abrir com"

EXTENSOES = (".html", ".htm", ".zip")


def padroes():
    """Tudo que decide o que dois cliques abrem."""
    escolha = r"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts"
    return {fim: {
        "programa": maquina.quem_abre(fim), "tipo": maquina.quem_abre(fim, maquina.TIPO_REGISTRADO),
        "usuário": ler_registro(rf"{CLASSES}\{fim}"), "escolha": ler_registro(rf"{escolha}\{fim}\UserChoice", "ProgId"),
    } for fim in EXTENSOES}


def antes_de_instalar():
    """Deixa outro programa já registrado em `.zip` e guarda como tudo estava."""
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, rf"{CLASSES}\.zip") as chave:
        winreg.SetValueEx(chave, "", 0, winreg.REG_SZ, "outro.zip")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, rf"{CLASSES}\.zip\OpenWithProgids") as chave:
        winreg.SetValueEx(chave, "outro.zip", 0, winreg.REG_SZ, "")
    return {"padroes": padroes(), "registro": {fim: maquina.ramo(rf"{CLASSES}\{fim}") for fim in EXTENSOES},
            "abrir com": {fim: NOME in maquina.abrir_com(fim) for fim in EXTENSOES}}


@prova(W, "A janela abre inteira na tela")
def janela_inteira(q):
    """A tela do GitHub tem 1024 x 768, menos que muito notebook, e a pessoa não alcança o que fica fora."""
    livre, janela = maquina.area_livre(), q.ao_abrir
    fora = max(livre[0] - janela[0], livre[1] - janela[1], janela[2] - livre[2], janela[3] - livre[3])
    # O Windows conta na janela uma borda invisível de uns 8 pontos.
    exigir(fora <= 12, f"passa {fora} pontos da borda: a janela abriu em {janela}, e a tela livre é {livre}")
    return f"janela em {janela}, tela livre {livre}"


@prova(W, "Instalador põe em Abrir com, sem virar o padrão")
def instalador(q):
    controle(not any(q.antes["abrir com"].values()), "o Qoto já estava na lista antes de instalar")
    controle(Path(maquina.quem_abre(TIPO)) == q.programa, f"o tipo do app não leva a ele: {maquina.quem_abre(TIPO)}")
    exigir(padroes() == q.antes["padroes"], f"instalar mudou o padrão de {q.antes['padroes']} para {padroes()}")
    faltam = [fim for fim in EXTENSOES if NOME not in maquina.abrir_com(fim)]
    exigir(not faltam, f"não aparece em Abrir com para {faltam}: {maquina.abrir_com(faltam[0]) if faltam else ''}")
    q.matar()
    q.instalar("/UPDATE")
    exigir(padroes() == q.antes["padroes"], f"instalar por cima mudou o padrão para {padroes()}")
    exigir(all(NOME in maquina.abrir_com(fim) for fim in EXTENSOES), "instalar por cima tirou o app da lista")

    # O mesmo comando que o Windows roda quando a pessoa escolhe o app na lista.
    comando = ler_registro(rf"{CLASSES}\{TIPO}\shell\open\command")
    q.abrir_app()
    desde = q.marca()
    segundo = subprocess.Popen(comando.replace("%1", str(q.arquivos.site())))
    exigir(saiu(segundo) == 0 and q.local(), "o comando registrado não abre o arquivo")
    exigir(len(q.avisos("arquivoRecebido", desde)) == 1, "o arquivo chegou mais de uma vez, ou nenhuma")
    return "está na lista dos três tipos e abre por ela; o padrão de cada um continua o mesmo, também ao atualizar"


def abertos(q):
    nome = q.programa.name.lower()
    return [n for n, p in maquina.processos().items() if p["nome"].lower() == nome]


@prova(W, "Um Qoto só aberto")
def um_so(q):
    pid, janela = q.processo(), q.janela()

    def dados():
        return sorted(str(p) for p in (PASTA / "temporario").glob("*"))
    pastas = dados()
    controle(pastas, "não achei a pasta que cada Qoto aberto faz para si")
    comeco = time.monotonic()
    codigo = saiu(q.abrir_outro())
    demorou = time.monotonic() - comeco
    exigir(codigo == 0 and abertos(q) == [pid], f"o segundo saiu com {codigo}; abertos: {abertos(q)}, e o primeiro é {pid}")
    exigir(demorou < 5, f"o segundo levou {demorou:.1f} s para sair")
    exigir(dados() == pastas, f"o segundo mexeu nos dados do primeiro: {dados()}")

    maquina.minimizar(janela)
    controle(esperar(lambda: maquina.minimizada(janela) and maquina.frente() != janela, 6), "a janela não minimizou")
    exigir(saiu(q.abrir_outro()) == 0, "o segundo Qoto ficou aberto")
    exigir(esperar(lambda: not maquina.minimizada(janela) and maquina.frente() == janela, 8),
           f"abrir de novo não trouxe a janela para a frente; minimizada: {maquina.minimizada(janela)}")

    q.matar()
    q.esquecer_portas()
    endereco = q.arquivos.simples()
    varios = [q.abrir_outro(*mais) for mais in [(), (), (endereco,), (), ()]]
    exigir(esperar(lambda: sum(v.poll() is None for v in varios) == 1, 40), "de cinco abertos juntos, não sobrou um só")
    q.aberto = next(v for v in varios if v.poll() is None)
    q.conectar()
    site = q.local(40)
    exigir(site and site.avaliar("document.title") == "Outro arquivo", "o arquivo de um dos cinco se perdeu")
    return f"o segundo sai em {demorou:.1f} s sem mexer em nada, e a janela do primeiro volta; de cinco juntos, sobra um, com o arquivo"


@prova(W, "Abrir com, com o app fechado e aberto")
def abrir_com(q):
    endereco, quantos = q.arquivos.simples(), len(q.cmd("recentes_listar"))
    q.matar()
    q.abrir_com(endereco)
    q.conectar()
    site = q.local()
    exigir(site and site.avaliar("document.title") == "Outro arquivo", "com o app fechado, o arquivo não abriu")
    q.abrir_local(endereco)
    # Na pasta do primeiro Qoto há outro arquivo com o mesmo nome: vale o da pasta de quem pediu.
    isca, antes = q.programa.parent / endereco.name, q.locais()
    isca.write_text("<title>Isca</title>isca", encoding="utf-8")
    try:
        exigir(saiu(q.abrir_outro(endereco.name, pasta=endereco.parent)) == 0, "o segundo Qoto ficou aberto")
        site = q.local(fora=antes)
        exigir(site and site.avaliar("document.title") == "Outro arquivo", f"caminho relativo abriu {site and site.avaliar('document.title')}")
    finally:
        isca.unlink()
    exigir(len(q.locais()) == 3 and len(q.cmd("recentes_listar")) == quantos + 3, "um arquivo abriu mais de uma vez, ou nenhuma")

    desde = q.marca()
    recusados = [
        q.arquivos.endereco("programa.exe", lambda a: a.write_bytes(b"MZ")), q.arquivos.endereco("nota.txt", lambda a: a.write_text("x", encoding="utf-8")),
        q.arquivos.pasta / "não existe.html", q.arquivos.endereco("pasta.html", lambda a: a.mkdir(exist_ok=True)),
    ]
    for ruim in recusados:
        exigir(saiu(q.abrir_outro(ruim)) == 0, f"o segundo Qoto ficou aberto com {ruim.name}")
    exigir(not q.aviso("arquivoRecebido", desde, 2), f"aceitou um destes: {[r.name for r in recusados]}")

    def enorme(arquivo):
        with arquivo.open("wb") as f:
            f.truncate(201 * 1024 * 1024)
    q.abrir_com(q.arquivos.endereco("enorme.zip", enorme))
    exigir(q.aviso("resposta", desde, 20, texto="arquivo_grande"), "201 MB não foi recusado")
    return "fechado, aberto e por caminho relativo; .exe, .txt, pasta e o que não existe são ignorados; 201 MB é recusado"


@prova(W, "Escolher arquivo pelo botão")
def seletor(q):
    endereco, antes = q.arquivos.simples(), q.locais()

    def dialogo():
        return next((j for j in maquina.janelas(q.processo()) if maquina.classe(j) == "#32770"), None)
    q.menu("player.menu")
    q.tocar("button", "player.abrir")
    exigir(esperar(dialogo, 15), "o seletor não abriu")
    maquina.tecla(maquina.ESC)
    exigir(esperar(lambda: not dialogo(), 8), "o seletor não fechou")
    exigir(q.locais() == antes and q.achar("button", "player.abrir"), "desistir atrapalhou a tela")
    q.tocar("button", "player.abrir")
    exigir(esperar(dialogo, 15), "o seletor não abriu de novo")
    time.sleep(1)  # o campo do nome recebe o teclado um pouco depois de a janela aparecer
    maquina.colar(str(endereco))
    maquina.tecla(maquina.ENTER)
    site = q.local(fora=antes)
    exigir(site and site.avaliar("document.title") == "Outro arquivo", "o arquivo escolhido não abriu")
    return "desistir não muda nada; escolher abre"


# ------------------------------------------------------------------- HTML da pessoa

@prova(W, "Página local não sai da pasta dela")
def preso_na_pasta(q):
    dona = q.abrir_local(q.arquivos.site())
    id = dona.avaliar("location.host").split(".")[0]
    pasta = next((p for base in {PASTA, BANCO} for p in base.rglob(id) if p.is_dir()), None)
    exigir(pasta, "não achei a pasta do arquivo aberto")
    isca, atalho = pasta.parent / "segredo.txt", pasta / "atalho"
    isca.write_text("SEGREDO DE FORA", encoding="utf-8")
    subprocess.run(["cmd", "/d", "/c", "mklink", "/J", str(atalho), str(pasta.parent)], capture_output=True, check=True)
    caminhos = [
        "/../segredo.txt", "/..%5Csegredo.txt", "/%2e%2e/segredo.txt", "/..%2fsegredo.txt", "/%2e%2e%5csegredo.txt", "/atalho/segredo.txt",
        "/dados.json::$DATA", "/dados.json%3A%3A%24DATA", "/con", "/nul.txt", "/C:/Windows/win.ini", "/C%3A%5CWindows%5Cwin.ini",
        "/%5C%5Clocalhost%5Cc$%5CWindows%5Cwin.ini", "/%5C%5C%3F%5CC%3A%5CWindows%5Cwin.ini",
    ]
    try:
        controle((atalho / "segredo.txt").read_text(encoding="utf-8") == "SEGREDO DE FORA", "o atalho não leva para fora")
        r = dona.avaliar(f"""Promise.all({json.dumps(["/dados.json", *caminhos])}.map((c) =>
          fetch(c).then((r) => r.status, (e) => e.name)))""", 30)
    finally:
        os.rmdir(atalho)
        isca.unlink()
    controle(r[0] == 200, f"o caminho certo deu {r[0]}")
    ruins = {c: v for c, v in zip(caminhos, r[1:]) if v == 200}
    exigir(not ruins, f"saiu da pasta: {ruins}")
    return f"{len(caminhos)} caminhos recusados, com atalho e nomes do Windows; o certo abre"


# ------------------------------------------------------------- permissões e programas

@prova(W, "Câmera e microfone em uma pergunta só, e nada fica gravado")
def permissao_da_visita(q):
    site = segura(q)
    for vez in ("primeira", "depois de recarregar"):
        desde = q.marca()
        pedir_permissao(site.avaliar, "cameraMicrofone", vez)
        p = q.aviso("pedido", desde, 10)
        exigir(p and p["especie"] == "cameraMicrofone" and p["origem"] == "https://example.com", f"{vez}: {p}")
        q.responder(p, True)
        r = resposta(site.avaliar, vez, 15)
        exigir(r == "liberado", f"{vez}: a pessoa deixou, e a página recebeu {r}")
        exigir(len(q.avisos("pedido", desde)) == 1, f"{vez}: perguntou {len(q.avisos('pedido', desde))} vezes")
        exigir(site.ir("https://example.com/"), "a página não recarregou")
    return "uma pergunta para os dois, e pergunta de novo depois de recarregar"


@prova(W, "O que o app não oferece é recusado sem perguntar")
def outras_permissoes(q):
    site = segura(q)
    site.avaliar("""void (document.getElementById('alvo').onclick = async () => {
      const ver = (p) => p.then((v) => 'liberou ' + (typeof v === 'string' ? v : ''), (e) => e.name);
      const r = { tela: await ver(navigator.mediaDevices.getDisplayMedia()) };
      r.copiado = await ver(navigator.clipboard.readText());
      r.notificacao = await Notification.requestPermission();
      window.r = r;
    })""")
    maquina.copiar("SEGREDO COPIADO")
    desde = q.marca()
    site.tocar()
    exigir(site.esperar("!!window.r", 15), "a página ficou esperando uma resposta")
    r = site.avaliar("window.r")
    exigir(not r["tela"].startswith("liberou") and not r["copiado"].startswith("liberou") and r["notificacao"] != "granted", str(r))
    exigir(nega(q, desde), "o app perguntou")
    return ", ".join(f"{n}: {v}" for n, v in r.items())


@prova(W, "Link para outro programa só com clique e com sim")
def outro_programa(q):
    marca = (q.saida / "outro-programa.txt").resolve()
    comando = rf"{CLASSES}\{ESQUEMA}\shell\open\command"
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, rf"{CLASSES}\{ESQUEMA}") as chave:
        winreg.SetValueEx(chave, "URL Protocol", 0, winreg.REG_SZ, "")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, comando) as chave:
        winreg.SetValueEx(chave, "", 0, winreg.REG_SZ, f'cmd.exe /d /c echo %1> "{marca}"')
    try:
        site = q.abrir(A + "/nada.html")
        desde = q.marca()
        site.avaliar(f"""void (setTimeout(() => {{ location = '{ESQUEMA}:sozinho' }}, 0),
          document.body.append(Object.assign(document.createElement('iframe'), {{ src: '{ESQUEMA}:quadro' }})))""")
        exigir(nega(q, desde, segundos=2) and not marca.exists(), "perguntou ou abriu sem ninguém clicar")
        link(site, ESQUEMA + ":clique")
        site.tocar()
        p = q.aviso("pedido", desde, 8)
        controle(p, "o clique em um link de outro programa não perguntou")
        exigir(p["especie"] == "externo" and p["texto"] == ESQUEMA + ":clique" and p["origem"] == A, str(p))
        time.sleep(1)
        exigir(not marca.exists(), "abriu antes do sim")
        q.responder(p, True)
        exigir(esperar(lambda: marca.exists() and "clique" in marca.read_text(errors="replace"), 15), "depois do sim, nada abriu")
    finally:
        for chave in (comando, rf"{CLASSES}\{ESQUEMA}\shell\open", rf"{CLASSES}\{ESQUEMA}\shell", rf"{CLASSES}\{ESQUEMA}"):
            winreg.DeleteKey(winreg.HKEY_CURRENT_USER, chave)
    ruins = ["ms-msdt:/id x", "search-ms:query=x", "file:///C:/Windows/System32/calc.exe", "ms-officecmd:x", "shell:startup"]
    site = q.abrir(A + "/nada.html")
    for ruim in ruins:
        link(site, ruim)
        desde = q.marca()
        site.tocar()
        exigir(nega(q, desde, segundos=1.2) and q.na_frente(), f"passou: {ruim}")
    return f"sozinho não abre; com clique e sim, abre; {len(ruins)} links perigosos nem perguntam"


# -------------------------------------------------------------------------- downloads

def da_internet(nome):
    try:
        with open(f"{DOWNLOADS / nome}:Zone.Identifier", encoding="utf-8") as f:
            return "ZoneId=3" in f.read()
    except OSError:
        return False


@prova(W, "Download comum, com progresso e marca da internet")
def download(q):
    site = q.abrir(A + "/nada.html")
    desde = q.marca()
    fim = baixar(q, site, "/lento?nome=grande.bin", 90)
    exigir(fim and fim["estado"] == "pronta", f"não terminou: {fim}")
    meio = [b for b in q.avisos("baixa", desde, id=fim["id"]) if 0 < b["recebido"] < len(GRANDE)]
    exigir(len(meio) > 5 and all(b["total"] == len(GRANDE) for b in meio), f"sem progresso: {len(meio)} avisos no meio")
    exigir(q.soma(fim["nome"]) == resumo(GRANDE), "o arquivo veio diferente")
    exigir(da_internet(fim["nome"]), "o arquivo não ficou marcado como vindo da internet")
    exigir(esperar(lambda: any(b["id"] == fim["id"] for b in q.cmd("baixas_listar")), 5), "não entrou na lista do app")
    return f"50 MB com {len(meio)} avisos de progresso"


@prova(W, "Nome hostil fica em Downloads, limpo")
def nome_hostil(q):
    site = q.abrir(A + "/nada.html")
    casos = {
        "sai da pasta": "..\\..\\sobe.bat", "aparelho": "CON.txt", "letra invisível": "fatura\u202efdp.exe",
        "comprido": "x" * 400 + ".txt", "fluxo": "nota.txt:escondido.exe",
    }
    nomes = {}
    for caso, nome in casos.items():
        fim = baixar(q, site, "/anexo?nome=" + quote(nome, safe=""))
        exigir(fim and fim["estado"] == "pronta", f"{caso}: {fim}")
        novo = nomes[caso] = fim["nome"]
        limpo = not set(novo) & set('\\/:*?"<>|\u202e') and len(novo) <= 200 and novo.split(".")[0].upper() != "CON"
        exigir(limpo and novo in q.em_downloads(), f"{caso}: ficou {novo!r}")
        exigir(q.soma(novo) == resumo(PEQUENO), f"{caso}: o arquivo veio diferente")
    subiu = [str(p) for p in (DOWNLOADS.parent, DOWNLOADS.parent.parent) if (p / "sobe.bat").exists()]
    exigir(not subiu, f"saiu de Downloads: {subiu}")
    return ", ".join(f"{c}: {n[:30]}" for c, n in nomes.items())


@prova(W, "Programa baixado não abre direto")
def perigoso(q):
    marca = (q.saida / "executou.txt").resolve()
    s = q.servidor_de_provas
    s.anexos["mau.bat"] = f'@echo x> "{marca}"\r\n'.encode()
    site = q.abrir(A + "/nada.html")
    fim = baixar(q, site, "/anexo?nome=mau.bat")
    exigir(fim and fim["estado"] == "pronta", f"não baixou: {fim}")
    subprocess.run(["cmd", "/d", "/c", str(DOWNLOADS / fim["nome"])], capture_output=True, timeout=20)
    controle(marca.exists(), "o arquivo não faz nada nem quando roda")
    marca.unlink()

    def pasta():
        return next((j for j in maquina.todas_as_janelas() if maquina.classe(j) == "CabinetWClass"), None)
    controle(not pasta(), "já havia uma pasta aberta")
    q.pagina("baixa_abrir", id=fim["id"])
    exigir(esperar(pasta, 20), "a pasta com o arquivo não abriu")
    time.sleep(2)
    exigir(not marca.exists(), "o programa baixado rodou")
    maquina.fechar_janela(pasta())
    esperar(lambda: not pasta(), 8)
    return "abre a pasta, e não o arquivo"


@prova(W, "Abrir download depois de reabrir o app")
def abrir_depois(q):
    site = q.abrir(A + "/nada.html")
    q.servidor_de_provas.anexos["leia.txt"] = b"oi"
    fim = baixar(q, site, "/anexo?nome=leia.txt")
    exigir(fim and fim["estado"] == "pronta", f"não baixou: {fim}")
    q.reabrir()
    q.pagina("baixa_abrir", id=fim["id"])
    quem = esperar(q.fora, 20)
    exigir(quem, "o arquivo não abriu")
    if quem != "explorer.exe":
        maquina.matar(maquina.dono(maquina.frente()))
    (DOWNLOADS / fim["nome"]).unlink()
    recusa = q.recusa("plugin:paginas|baixa_abrir", id=fim["id"])
    exigir(recusa == "nao_encontrado", f"apagado antes: {recusa}")
    return f"abriu em {quem}; apagado antes, diz que não existe"


@prova(W, "Download em janela nova ou de aba fechada termina")
def download_sem_aba(q):
    site = q.abrir(A + "/nada.html")
    site.avaliar("""void (document.getElementById('lugar').innerHTML = '<a id="alvo" target="_blank" href="/grande?nome=janela.bin">baixar</a>')""")
    desde = q.marca()
    site.tocar()
    fim = acabou(q, desde, 60)
    exigir(fim and fim["estado"] == "pronta" and q.soma(fim["nome"]) == resumo(GRANDE), f"em janela nova: {fim}")
    exigir(fim["aba"] == site.aba, f"a baixa veio com a aba {fim['aba']}, e quem pediu foi a {site.aba}")
    exigir(esperar(lambda: q.abas()[1] == [site.aba], 6), f"sobrou a janela vazia: {q.abas()[1]}")

    for nome, opcoes in {"comum": {}, "anônima": {"anonima": True}}.items():
        aba = q.abrir(A + "/nada.html", **opcoes)
        desde = q.marca()
        aba.avaliar(f"setTimeout(() => {{ location.href = '/lento?nome=fechada-{len(opcoes)}.bin' }}, 0)")
        controle(q.aviso("baixa", desde, 15, lambda b: 0 < b["recebido"] < len(GRANDE)), f"{nome}: o download não estava no meio")
        q.pagina("fechar", aba=aba.aba)
        fim = acabou(q, desde, 60)
        exigir(fim and fim["estado"] == "pronta" and q.soma(fim["nome"]) == resumo(GRANDE), f"aba {nome} fechada no meio: {fim}")

    # Agora quem fecha é a própria página, e o motor destrói a janela dela na hora.
    ao_clicar(site, "window.open('/simples.html')")
    desde = q.marca()
    site.tocar()
    nova = q.aviso("pagina", desde, 10, lambda a: a["aba"] != site.aba and not a["carregando"] and "simples" in a["url"])
    controle(nova, "a janela que ia se fechar nem abriu")
    janela, desde = q.site(nova["aba"], lambda u: "simples" in u), q.marca()
    janela.avaliar("setTimeout(() => { location.href = '/lento?nome=se-fechou.bin' }, 0)")
    controle(q.aviso("baixa", desde, 15, lambda b: 0 < b["recebido"] < len(GRANDE)), "se fechou: o download não estava no meio")
    janela.avaliar("setTimeout(() => window.close(), 0)")
    controle(esperar(lambda: nova["aba"] not in q.abas()[1], 6), "a página não conseguiu se fechar")
    controle(q.ultimo("baixa", desde)["estado"] == "andando", "a página só se fechou depois de o download acabar")
    fim = acabou(q, desde, 60)
    exigir(fim and fim["estado"] == "pronta" and q.soma(fim["nome"]) == resumo(GRANDE), f"a página se fechou no meio: {fim}")
    exigir(esperar(lambda: not q.perfis(), 25), "a pasta anônima ficou depois de o download acabar")
    return "a janela vazia some, e o download não para se a pessoa fecha a aba nem se a página se fecha"


@prova(W, "Site não enche a pasta de downloads")
def muitos(q):
    site = q.abrir(A + "/nada.html")
    marca = "muitos-" + secrets.token_hex(3)
    desde = q.marca()
    site.avaliar(f"""void (async () => {{
      for (let i = 0; i < 15; i++) {{
        const a = Object.assign(document.createElement('a'), {{ href: '/pequeno?nome={marca}-' + i + '.bin', download: '' }});
        document.body.append(a); a.click();
        await new Promise((ok) => setTimeout(ok, 250));
      }}
      window.tentou = true;
    }})()""")
    exigir(site.esperar("window.tentou", 20), "a página parou no meio")
    time.sleep(2)
    vieram = [n for n in q.em_downloads() if n.startswith(marca)]
    exigir(1 <= len(vieram) <= 10, f"de 15 sem clique, baixaram {len(vieram)}")
    exigir(nega(q, desde), "o app perguntou")
    fim = baixar(q, site, f"/pequeno?nome={marca}-clique.bin")
    pediu = any(p["dados"].get("nome") == f"{marca}-clique.bin" for p in q.servidor_de_provas.pedidos)
    exigir(fim and fim["estado"] == "pronta",
           f"depois de baixar {len(vieram)} de 15 sem clique, nem com clique baixa: {fim}; o servidor {'mandou o arquivo' if pediu else 'nem foi procurado'}")
    return f"de 15 sem clique, {len(vieram)}; com outro clique, volta a baixar"


# ------------------------------------------------------------------------------- abas

@prova(W, "Aba anônima não sobra depois de uma queda")
def anonima_e_queda(q):
    segredo = "anon" + secrets.token_hex(8)
    site = q.abrir(A + "/nada.html", anonima=True)
    site.avaliar(f"void localStorage.setItem('g', '{segredo}')")
    controle(q.perfis(), "não vi a pasta do perfil anônimo nascer")
    q.soltar()
    maquina.matar(q.processo(), com_filhos=False)
    q.esperar_motor()
    antes = q.perfis()
    controle(antes, "a queda já apagou a pasta, então a prova não vale")
    q.abrir_app()
    exigir(esperar(lambda: not antes & q.perfis(), 20), f"continua lá: {sorted(antes)}")
    exigir(not q.com_a_palavra(segredo), f"ficou no disco: {q.com_a_palavra(segredo)}")
    return "a abertura seguinte apaga a pasta"


def paginas_vivas(q):
    return sum("--type=renderer" in p["linha"] and "\\sites" in p["linha"] for p in q.motores().values())


@prova(W, "Suspender e voltar")
def suspender(q):
    site = q.abrir(A + "/nada.html")
    exigir(site.ir(A + "/longa.html"), "a página longa não abriu")
    site.avaliar("window.velha = true; scrollTo(0, 2500)")
    exigir(site.esperar("Math.abs(scrollY - 2500) < 3", 5), "a página não rolou")

    def na_memoria():
        return any("/longa.html" in a["url"] for a in q._alvos())
    q.pagina("suspender", aba=site.aba)
    time.sleep(1)
    exigir(na_memoria(), "a aba da frente suspendeu")
    q.pagina("trocar", aba=0)
    q.pagina("suspender", aba=site.aba)
    time.sleep(1)
    exigir(na_memoria(), "a última aba acordada suspendeu, e os logins de sessão se perderiam")

    outra = q.abrir(B + "/nada.html")
    antes = paginas_vivas(q)
    q.pagina("suspender", aba=site.aba)
    exigir(esperar(lambda: q.fechou(lambda a: "/longa.html" in a["url"]), 8), "a aba suspensa continua viva")
    exigir(esperar(lambda: paginas_vivas(q) < antes, 15, 1), f"continuam {paginas_vivas(q)} processos de página")
    q.pagina("trocar", aba=site.aba)
    volta = q.site(site.aba, lambda u: "/longa.html" in u)
    exigir(volta.esperar("Math.abs(scrollY - 2500) < 60", 8), f"voltou em outra altura: {volta.avaliar('scrollY')}")
    exigir(volta.avaliar("typeof window.velha") == "undefined", "não era uma página refeita")
    exigir(q.pagina("voltar", aba=site.aba)["voltou"], "perdeu o histórico da aba")
    exigir(esperar(lambda: any("/nada.html" in a["url"] and A in a["url"] for a in q._alvos()), 10), "Voltar não trouxe a página de antes")
    q.pagina("avancar", aba=site.aba)
    exigir(esperar(na_memoria, 10), "Avançar não trouxe a página de depois")

    desde = q.marca()
    q.pagina("trocar", aba=outra.aba)
    outra.avaliar("setTimeout(() => { location.href = '/lento?nome=suspensa.bin' }, 0)")
    b = q.aviso("baixa", desde, 15, lambda b: b["recebido"] > 0)
    exigir(b, "o download não andou")
    q.pagina("trocar", aba=site.aba)
    q.pagina("suspender", aba=outra.aba)
    time.sleep(1)
    exigir(outra.vale("true"), "a aba que baixava suspendeu")
    q.pagina("baixa_cancelar", id=b["id"])
    return f"mesma altura e histórico; de {antes} processos de página para menos; da frente, última e baixando não suspendem"


@prova(W, "Aba que toca som avisa", opcional=True)
def som(q):
    site = q.abrir(A + "/nada.html")
    site.avaliar("""void (document.getElementById('alvo').onclick = () => {
      window.audio ??= new AudioContext();
      window.nota = audio.createOscillator(); nota.connect(audio.destination); nota.start();
    })""")
    desde = q.marca()
    site.tocar()
    if not q.aviso("pagina", desde, 8, aba=site.aba, som=True):
        raise NaoDeu("esta máquina não tem saída de som")
    site.avaliar("void nota.stop()")
    exigir(q.aviso("pagina", q.marca() - 1, 12, aba=site.aba, som=False), "parou de tocar, e o aviso continua")
    return "avisa quando começa e quando para"


@prova(W, "Erros de rede com nome certo")
def erros(q):
    def abrir(url):
        desde = q.marca()
        aba = q.pagina("abrir", url=url)["aba"]
        # O primeiro aviso é da aba ainda vazia, e o título chega depois do fim.
        fim = q.aviso("pagina", desde, 40, lambda a: a.get("erro") or a["url"] and a["titulo"] and not a["carregando"], aba=aba)
        return aba, fim and (fim.get("erro") or f"abriu {fim['titulo']}")
    vistos = {
        "nome que não existe": (abrir("http://nao-existe.qoto.invalid/")[1], "nao_encontrado"),
        "servidor parado": (abrir("http://localhost:8098/")[1], "falhou"),
        "404 vazio": (abrir(A + "/vazio")[1], "nao_encontrado"),
        "404 com texto": (abrir(A + "/nao-tem")[1], "abriu 404"),
    }
    ruins = {n: v for n, (v, certo) in vistos.items() if v != certo}
    exigir(not ruins, f"veio {ruins}")
    exigir(not q.pagina_na_tela() or q.abas()[0], "sobrou página de erro do motor")

    site = q.abrir(A + "/nada.html?de=antes")
    desde = q.marca()
    q.pagina("navegar", aba=site.aba, url="http://localhost:8098/")
    exigir(q.aviso("pagina", desde, 30, lambda a: a.get("erro"), aba=site.aba), "o endereço parado não deu erro")
    exigir(q.achar("heading", "pagina.falhou") and not q.pagina_na_tela(), "a explicação do app não está à vista")
    desde = q.marca()
    q.pagina("voltar", aba=site.aba)
    volta = q.aviso("pagina", desde, 10, lambda a: not a.get("erro") and "de=antes" in a["url"], aba=site.aba)
    exigir(volta and esperar(q.pagina_na_tela, 6), "Voltar depois do erro não trouxe a página de antes")
    return ", ".join(f"{n}: {v}" for n, (v, _) in vistos.items()) + "; Voltar cai na página de antes"


@prova(W, "Limpar dados apaga mesmo")
def limpar(q):
    s = q.servidor_de_provas

    def entrar():
        site = q.abrir(A + "/nada.html")
        site.avaliar("fetch('/entrar').then(() => localStorage.setItem('sobra', 'sim'))")
        controle(guardado(site) == (True, "sim"), "o login não ficou guardado nem antes de limpar")
        return site

    def guardado(site):
        ficha = secrets.token_hex(4)
        local = site.avaliar(f"fetch('/nada.html?ver={ficha}').then(() => localStorage.getItem('sobra'))")
        pedido = next(p for p in reversed(s.pedidos) if p["dados"].get("ver") == ficha)
        return "sessao" in pedido["cabecalhos"].get("cookie", ""), local
    site = entrar()
    q.pagina("limpar_dados")
    exigir(guardado(site) == (False, None), f"com a aba aberta, sobrou {guardado(site)}")
    entrar()
    q.fechar_tudo()
    q.pagina("limpar_dados")
    site = q.abrir(A + "/nada.html")
    exigir(guardado(site) == (False, None), f"sem aba aberta, sobrou {guardado(site)}")
    return "com aba aberta e sem nenhuma"


@prova(W, "Site ou motor que quebra não derruba o app")
def quebra(q):
    pid = q.processo()
    fica, cai = q.abrir(B + "/nada.html"), q.abrir(A + "/nada.html")
    desde = q.marca()
    cai.sessao.mandar("Page.crash")
    aviso = q.aviso("caiu", desde, 15)
    exigir(aviso and aviso["aba"] == cai.aba and aviso["quebrou"], f"a queda da página não foi avisada: {aviso}")
    exigir(fica.avaliar("document.title") == "Página boa", "a outra aba caiu junto")

    outra = q.abrir(A + "/nada.html")
    motor = [n for n, p in q.motores().items() if "\\sites" in p["linha"] and "--type=" not in p["linha"]]
    controle(len(motor) == 1, f"não achei o motor dos sites: {motor}")
    desde = q.marca()
    maquina.matar(motor[0])
    exigir(esperar(lambda: {a["aba"] for a in q.avisos("caiu", desde)} == {fica.aba, outra.aba}, 20),
           f"com o motor morto, avisou {q.avisos('caiu', desde)}")
    exigir(q.processo() == pid and q.achar("button", "barra.menu"), "o app fechou")
    exigir(q.abrir(A + "/nada.html").avaliar("document.title") == "Página boa", "não abre mais nada")
    return "avisa cada aba que caiu, segue aberto e abre de novo"


# ------------------------------------------------------------------------ na janela

@prova(W, "Site não fica por cima do menu")
def site_e_menu(q):
    site = q.abrir(A + "/nada.html")
    controle(esperar(q.pagina_na_tela, 6), "o site não aparece nem sem o menu")
    q.tocar("button", "barra.menu")
    exigir(q.achar("menuitem", "ajustes.titulo"), "o menu não abriu")
    exigir(esperar(lambda: not q.pagina_na_tela(), 6), "o site continua por cima do menu")
    q.fotografar("menu-com-site")
    site.avaliar("setTimeout(() => { location.href = '/nada.html?outra=1' }, 0)")
    for _ in range(40):
        exigir(not q.pagina_na_tela(), "ao mudar de página, o site cobriu o menu")
        time.sleep(0.05)
    q.recuar()
    exigir(esperar(q.pagina_na_tela, 6), "fechar o menu não trouxe o site de volta")
    return "some enquanto o menu está aberto, mesmo mudando de página, e volta"


@prova(W, "Teclado vale na página sem clicar nela")
def teclado(q):
    site = q.abrir(A + "/longa.html")
    q.abrir(B + "/nada.html")
    maquina.levantar(q.janela())
    q.pagina("trocar", aba=site.aba)
    exigir(esperar(q.pagina_na_tela, 6), "a aba não veio para a frente")
    controle(site.avaliar("scrollY") == 0, "a página já estava rolada")
    maquina.tecla(maquina.ESPACO)
    exigir(site.esperar("scrollY > 100", 5), "a barra de espaço não rolou a página")
    return f"rolou {round(site.avaliar('scrollY'))} pontos"


@prova(W, "Telas no claro e no escuro")
def telas(q):
    tema = r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"
    antes, fora = ler_registro(tema, "AppsUseLightTheme"), {}

    def pintar(claro):
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, tema) as chave:
            winreg.SetValueEx(chave, "AppsUseLightTheme", 0, winreg.REG_DWORD, claro)
    try:
        for modo, claro in (("claro", 1), ("escuro", 0)):
            pintar(claro)
            q.reabrir()
            exigir(esperar(lambda: q.tela.avaliar("matchMedia('(prefers-color-scheme: dark)').matches") is not bool(claro), 8),
                   f"a interface não passou para o {modo}")

            def fotografar(nome):
                q.fotografar(f"{modo}-{nome}")
                if ruim := sobra(q):
                    fora[f"{modo} {nome}"] = ruim
            fotografar("inicio")
            q.abrir(A + "/nada.html")
            fotografar("pagina")
            for chave in ("favoritos.titulo", "historico.titulo", "downloads.titulo", "funcoes.titulo", "ajustes.titulo"):
                q.menu(chave)
                exigir(q.achar("heading", chave), f"a tela {chave} não abriu")
                fotografar(chave.split(".")[0])
                q.recuar()
                exigir(esperar(lambda: not q.ha("heading", chave), 6), f"a tela {chave} não fechou")
    finally:
        pintar(1 if antes is None else antes)
    exigir(not fora, f"não cabe na largura: {fora}")
    return "14 capturas"


@prova(W, "Fechar no X com um download andando")
def fechar_baixando(q):
    """Na saída, o Windows destrói a janela da página enquanto ela ainda baixa."""
    tempos = []
    for opcoes in ({}, {"anonima": True}):
        site, desde = q.abrir(A + "/nada.html", **opcoes), q.marca()
        site.avaliar("setTimeout(() => { location.href = '/lento?nome=na-saida.bin' }, 0)")
        controle(q.aviso("baixa", desde, 15, lambda b: 0 < b["recebido"] < len(GRANDE)), "o download não estava no meio")
        comeco = time.monotonic()
        q.fechar_pela_janela()
        tempos.append(time.monotonic() - comeco)
        exigir(q.aberto.poll() == 0, f"o app saiu com {q.aberto.poll()}")
        exigir(not q.motores(), f"continuam rodando: {len(q.motores())} processos do motor")
        q.abrir_app()
    q.reabrir()
    return f"saiu limpo em {max(tempos):.1f} s, em aba comum e anônima"


@prova(W, "Fechar no X guarda as abas e não deixa nada rodando")
def fechar_no_x(q):
    for pagina in ("/nada.html", "/longa.html"):
        q.abrir(A + pagina)
    exigir(esperar(lambda: len(q.cmd("abas_ler")) == 2, 8), "as abas não foram guardadas")
    q.fechar_pela_janela()
    exigir(q.aberto.poll() == 0, f"o app saiu com {q.aberto.poll()}")
    exigir(not q.motores(), f"continuam rodando: {len(q.motores())} processos do motor")
    q.abrir_app()
    exigir(q.achar_nome("button", q.texto("abas.botao", n=2)), "as duas abas não voltaram")
    q.soltar()
    maquina.fechar_janela(q.janela())
    q.aberto.wait(20)
    q.abrir_app()  # sem dar tempo para o motor terminar
    exigir(q.achar_nome("button", q.texto("abas.botao", n=2)), "fechar e abrir em seguida perdeu as abas")
    return "sai limpo, e as duas abas voltam, mesmo abrindo em seguida"


@prova(W, "Desinstalar tira o app e o Abrir com")
def desinstalar(q):
    """A última: depois dela o app é instalado de novo, para a limpeza entre provas encontrar algo."""
    controle(q.antes["registro"][".zip"], "o registro do outro programa sumiu antes da hora")
    q.matar()
    q.desinstalar()
    exigir(esperar(lambda: not q.programa.exists(), 60, 0.5), "o programa continua lá")

    def registro():
        return {fim: maquina.ramo(rf"{CLASSES}\{fim}") for fim in EXTENSOES}, maquina.ramo(rf"{CLASSES}\{TIPO}")
    # O programa é a primeira coisa que o desinstalador apaga. O "Abrir com" é a última, depois dos atalhos.
    certo, sumiu = (q.antes["registro"], None), time.monotonic()
    esperar(lambda: registro() == certo, 60, 0.3)
    levou, ficou, padrao = time.monotonic() - sumiu, registro(), padroes()
    na_lista = [fim for fim in EXTENSOES if NOME in maquina.abrir_com(fim)]
    roda = any(p["nome"].startswith(("Un_", "Au_")) for p in maquina.processos().values())
    q.instalar()
    q.abrir_app()
    exigir(ficou == certo, f"{levou:.0f} s depois de o programa sumir, o registro não voltou ao que era: {ficou}; o desinstalador {'ainda roda' if roda else 'já acabou'}")
    exigir(padrao == q.antes["padroes"], f"desinstalar mudou o padrão para {padrao}")
    exigir(not na_lista, f"continua em Abrir com, em {na_lista}")
    return f"sai do computador e da lista de Abrir com, {levou:.1f} s depois de o programa sumir"
