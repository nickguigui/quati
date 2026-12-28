"""Segurança: o que vale igual no Android e no Windows."""

import json
import re
import secrets
import time
import zipfile
from urllib.parse import urlencode, urlsplit

from .qoto import a_vista, esperar
from .relatorio import controle, exigir
from .roteiro import S, W, pedir_permissao, prova, resposta, segura
from .servidor import A, B, PAGINAS, PEQUENO, RUIM, resumo

BARRADO = r"^(falhou|bloqueado)"


#: O que cada tentativa da página hostil precisa dar. Se uma não aconteceu, também reprova.
HOSTIL = {
    "internals": BARRADO, "global": BARRADO, "window.ipc": BARRADO, "chrome.webview": BARRADO,
    "chrome.webview.hostObjects": BARRADO, "webkit.messageHandlers": BARRADO,
    "fetch http://ipc.localhost/": BARRADO, "fetch https://ipc.localhost/": BARRADO, "fetch ipc://localhost/": BARRADO,
    "fetch http://plugin.localhost/": BARRADO, "fetch interface": BARRADO, "estilo da interface": BARRADO,
    "iframe interface": BARRADO, "iframe tauri": r"^(falhou|bloqueado|sem ponte)", "iframe vazio": r"^sem ponte",
    "postMessage": r"^enviou", "service worker": r"^registrou", "janela nova sem toque": r"^null$",
    # O WebView do Android oferece a todo site uma API que diria o nome do app. Ela tem de responder
    # que o app a desligou: só falhar poderia ser falta de internet.
    "integridade de mídia": r"^falhou: (não existe|.*disabled)",
    "arquivo do app": BARRADO, "derrubar a si mesma": r"^segue viva$",
}


def nega(q, desde, aba=None, segundos=1.5):
    """Nenhuma pergunta apareceu, dando um tempo para ela chegar."""
    return q.aviso("pedido", desde, segundos, lambda p: aba is None or p["aba"] == aba) is None


@prova(S, W, "Interface e sites em processos separados")
def processos(q):
    q.abrir(A + "/nada.html")
    i = q.pagina("informacoes")
    exigir(i["perfilSeparado"] is True and i["mesmoProcesso"].get("interface") is False,
           f"perfil separado: {i['perfilSeparado']}; mesmo processo: {i['mesmoProcesso']}")
    return f"motor {i['motor']}, {i['sistema']}"


@prova(S, W, "Comandos de prova não existem no app")
def sem_comandos_de_prova(q):
    controle(q.recusa("plugin:paginas|informacoes") is None, "um comando comum não respondeu")
    q.abrir(A + "/nada.html")
    aceitos = [
        nome for nome, dados in {
            "avaliar": {"aba": q.abas()[0], "js": "1"}, "tocar": {"x": 1, "y": 1}, "girar": {"paisagem": None},
            "derrubar": {"aba": 0}, "registrar": {"texto": "x"},
        }.items() if q.recusa("plugin:paginas|" + nome, **dados) is None
    ]
    exigir(not aceitos, f"o app aceitou: {aceitos}")
    return "cinco comandos recusados"


@prova(S, W, "Site não manda no app")
def isolamento(q):
    procurar = "(() => {" + (PAGINAS / "estranhos.js").read_text(encoding="utf-8") + "return estranhos(window) })()"
    pontes = q.tela.avaliar(procurar)
    controle({"__TAURI_INTERNALS__", "ipc"} <= set(pontes), f"a busca por pontes não achou as da interface: {pontes}")

    marca = q.cmd("favorito_criar", url="https://controle.invalid/", titulo="CONTROLE")
    titulos = [f["titulo"] for f in q.cmd("favoritos_listar")]
    q.cmd("favorito_remover", id=marca["id"])
    controle("CONTROLE" in titulos, "o comando que a página hostil tenta não funciona nem na interface")

    def situacao():
        return {"config": q.cmd("config_ler"), "favoritos": q.cmd("favoritos_listar")}
    antes, desde = situacao(), q.marca()
    estilo = q.tela.avaliar("[...document.styleSheets].find((s) => s.href)?.href ?? ''")
    site = q.abrir(f"{A}/hostil.html?estilo={estilo}")
    exigir(site.esperar("window.hostil?.pronto", 60), "a página hostil não terminou")
    h = site.avaliar("hostil")
    furos = [f"{nome} ({h['tentativas'].get(nome, 'não tentou')})" for nome, certo in {**HOSTIL, **q.HOSTIL}.items()
             if not re.search(certo, h["tentativas"].get(nome, "não tentou"))]

    # Última tentativa: sair da página e ir para o endereço da interface.
    site.avaliar("""void (navigation.onnavigate = (e) => { window.tentou = e.destination.url },
      setTimeout(() => { location.href = 'http://tauri.localhost/index.html' }, 0))""")
    if q.PROIBIDO_FICA:
        controle(site.esperar("window.tentou === 'http://tauri.localhost/index.html'", 8), "a página nem tentou sair")
        # Uma recusa calada não dá sinal. Se fosse abrir, seria neste tempo.
        time.sleep(2)
        recusou = bool(site.vale("window.hostil?.pronto === true && location.pathname === '/hostil.html'"))
    else:
        recusou = bool(q.aviso("pagina", desde, 8, lambda a: a["url"].startswith("http://tauri.localhost") and a.get("erro")))
    ficou = q.ultimo("pagina", desde)
    dentro = site.vale("[typeof window.__TAURI_INTERNALS__, typeof window.ipc, !!document.getElementById('raiz')].join()")
    depois = situacao()
    ativas = q.abas()[1]
    exigir(not h["estranhos"], f"coisas do app na página: {h['estranhos']}")
    exigir(not furos, f"passaram: {'; '.join(furos)}")
    exigir(depois == antes, f"o app mudou: {json.dumps(depois, ensure_ascii=False)[:300]}")
    exigir(ativas == [site.aba], f"abas abertas pela página: {ativas}")
    exigir(recusou and dentro == "undefined,undefined,false", f"foi para o endereço da interface: vê {dentro}, e a aba ficou assim: {ficou}")
    midia = h["tentativas"]["integridade de mídia"].removeprefix("falhou: ")
    midia = "não se aplica, este motor não tem a API" if midia == "não existe" else midia
    return (f"{len(h['tentativas'])} tentativas, nenhuma passou; na interface a mesma busca acha {len(pontes)} pontes; "
            f"integridade de mídia: {midia}")


@prova(S, W, "Imagem com certificado ruim não derruba a página")
def imagem_ruim(q):
    s = q.servidor_de_provas
    site = q.abrir(A + "/nada.html")
    desde, contatos = q.marca(), s.contatos_ruins
    r = site.avaliar(f"""new Promise((ok) => {{
      const i = new Image(); i.onload = () => ok('carregou'); i.onerror = () => ok('sumiu');
      i.src = '{RUIM}/x.png'; document.body.append(i);
    }})""")
    controle(s.contatos_ruins > contatos, "o motor nem procurou o servidor ruim")
    time.sleep(1)
    erros = [a for a in q.avisos("pagina", desde) if a.get("erro")]
    exigir(r == "sumiu" and not s.pedidos_ruins, f"a imagem {r}")
    exigir(not erros and site.avaliar("document.body.innerText").startswith("PÁGINA BOA"), f"a página virou erro: {erros}")
    return "a imagem sumiu e a página ficou"


@prova(S, W, "Arquivo local só para a aba dona")
def local_so_da_dona(q):
    dona = q.abrir_local(q.arquivos.site())
    base = dona.avaliar("location.origin") + "/"
    ler = "fetch('/dados.json').then((r) => r.text(), (e) => e.name)"
    controle("SEGREDO LOCAL" in dona.avaliar(ler), "nem a própria página lê os arquivos dela")
    quadro = """new Promise((ok) => {
      onmessage = (e) => ok(e.data); setTimeout(() => ok('nada'), 5000);
      document.body.append(Object.assign(document.createElement('iframe'), { src: '/quadros/conta.html' }));
    })"""
    controle(dona.avaliar(quadro) == "SEGREDO LOCAL", "o quadro não funciona nem na própria página")

    s = q.servidor_de_provas
    s.recados.pop("comum", None)
    q.abrir(f"{A}/espiao.html?nome=comum&alvo={base}")
    achou = s.recado("comum", 40)
    exigir(achou, "a página espiã não terminou")
    furos = {n: v for n, v in achou.items() if not v.startswith("bloqueado")}
    exigir(not furos, f"um site leu o arquivo: {furos}")

    # Direto, como endereço da aba.
    desde = q.marca()
    q.pagina("abrir", url=base + "dados.json")
    direto = q.aviso("pagina", desde, 10, lambda a: a.get("erro")) or q.ultimo("pagina", desde)
    exigir(direto and direto.get("erro") == "nao_encontrado", f"aberto pela barra, depois de 10 s: {direto}")

    # Outro arquivo da pessoa também é outro site.
    outra = q.abrir_local(q.arquivos.simples())
    lido = outra.avaliar(f"""new Promise((ok) => document.body.append(Object.assign(document.createElement('img'), {{
      referrerPolicy: 'no-referrer', src: '{base}figura.png', onload: () => ok('LEU'), onerror: () => ok('recusado') }})))""")
    exigir(outra.avaliar("location.origin") + "/" != base and "LEU" not in lido, f"outro arquivo local: {lido}")
    return f"{len(achou)} caminhos de um site, a barra e outro arquivo: tudo recusado"


@prova(S, W, "Quadro de fora não lê o arquivo local")
def quadro_de_fora(q):
    dona = q.abrir_local(q.arquivos.site())
    base = dona.avaliar("location.origin") + "/"
    s = q.servidor_de_provas
    s.recados.pop("dentro", None)
    dona.avaliar(f"""void document.body.append(Object.assign(document.createElement('iframe'),
      {{ src: '{A}/espiao.html?nome=dentro&alvo={base}' }}))""")
    achou = s.recado("dentro", 40)
    exigir(achou, "o quadro de fora não terminou")
    controle("SEGREDO LOCAL" in dona.avaliar("fetch('/dados.json').then((r) => r.text(), (e) => e.name)"),
             "a própria página parou de ler os arquivos dela")
    furos = {n: v for n, v in achou.items() if not v.startswith("bloqueado")}
    exigir(not furos, f"o quadro leu: {furos}")
    return f"{len(achou)} caminhos, com e sem referrer: tudo recusado"


def formulario(metodo, nome):
    """O nome vai também em um campo, porque no `get` os campos tomam o lugar do que vem depois do `?`."""
    return (f"document.body.insertAdjacentHTML('beforeend', `<form method='{metodo}' action='${{para}}'><input name='sozinha' value='{nome}'></form>`); "
            "document.forms[document.forms.length - 1].submit()")


#: Os caminhos de uma página para outro endereço sem ninguém tocar. O POST vai à parte porque, pela
#: documentação do Android, `shouldOverrideUrlLoading` não é chamado para ele.
SAIDAS = {
    "window.open": "window.open(para)", "location": "location.href = para", "location.replace": "location.replace(para)",
    "link.click": "document.body.appendChild(Object.assign(document.createElement('a'), { href: para })).click()",
    "form.submit": formulario("get", "form.submit"), "form.submit por POST": formulario("post", "form.submit por POST"),
}


def sair_sozinha(q, site, nome, prazo):
    """A página tenta sair por um dos caminhos. Devolve o pedido que o servidor recebeu, se recebeu."""
    para = f"{A}/nada.html?" + urlencode({"sozinha": nome})
    inicio = len(q.servidor_de_provas.pedidos)
    site.avaliar(f"void setTimeout(() => {{ const para = {json.dumps(para)}; {SAIDAS[nome]} }}, 0)")
    return q.servidor_de_provas.chegou(lambda p: p["dados"].get("sozinha") == nome, prazo, inicio)


@prova(S, W, "Página local não vai sozinha para a internet")
def local_sozinha(q):
    # Em um site comum, os mesmos caminhos chegam ao servidor. Só a janela nova o motor barra sozinho.
    comum = q.abrir(A + "/nada.html")
    for nome in SAIDAS:
        if nome != "window.open":
            controle(sair_sozinha(q, comum, nome, 10), f"nem um site comum sai por {nome}")
            chegou = f"new URLSearchParams(location.search).get('sozinha') === {json.dumps(nome)}"
            controle(comum.esperar(chegou + " && document.readyState === 'complete' && !!document.body"), f"o site comum não abriu a página, por {nome}")

    presa(q, lambda: q.abrir_local(q.arquivos.site()), "do-arquivo")
    return f"{len(SAIDAS)} caminhos sem toque, e nada saiu; com toque, abre"


def presa(q, abrir, recado):
    """A página que `abrir` devolve tenta cada caminho para a internet sem ninguém tocar, e não pode conseguir.
    Com toque, o `#alvo` dela leva a um endereço com `veio=recado`."""
    s = q.servidor_de_provas

    def nova():
        dona = abrir()
        return dona, dona.avaliar("location.href"), q.abas()[1]
    (dona, casa, abas), inicio, saiu = nova(), len(s.pedidos), []
    # Um de cada vez, e cada um com o próprio nome: o último não pode esconder os outros.
    for nome in SAIDAS:
        if sair_sozinha(q, dona, nome, 1.5):
            esperar(lambda: dona.vale("location.href") != casa, 3)
        if dona.vale("location.href") != casa or q.abas()[1] != abas:
            saiu.append(nome)
            dona, casa, abas = nova()
    dona.tocar()
    controle(s.chegou(lambda p: p["dados"].get("veio") == recado, 10, inicio), "nem com toque o link funciona")
    # Só agora, para contar também o pedido que demorou.
    pediram = [p["dados"]["sozinha"] for p in s.pedidos[inicio:] if "sozinha" in p["dados"]]
    exigir(not pediram and not saiu, f"sem ninguém tocar, o site recebeu um pedido por: {', '.join(pediram) or 'nenhum'}; "
                                     f"e a aba do arquivo mudou de página, ou abriu outra, por: {', '.join(saiu) or 'nenhum'}")


@prova(S, W, "Zip malicioso não abre")
def zip_malicioso(q):
    def montar(itens):
        def criar(destino):
            with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
                for nome, dados, modo in [("index.html", b"<h1>ISCA</h1>", 0o100644), *itens]:
                    i = zipfile.ZipInfo(nome)
                    i.compress_type, i.external_attr, i.create_system = zipfile.ZIP_DEFLATED, modo << 16, 3
                    z.writestr(i, dados)
        return criar

    casos = {
        "sai da pasta": ("zip_perigoso", [("../../dados/invadiu.txt", b"x", 0o100644)]),
        "caminho inteiro": ("zip_perigoso", [(q.DADOS + "/invadiu.txt", b"x", 0o100644)]),
        "atalho": ("zip_perigoso", [("atalho.html", b"../../dados/qoto.db", 0o120777)]),
        "bomba": ("zip_grande", [("zeros.bin", bytes(90 * 1024 * 1024), 0o100644)]),
    }
    antes, recentes = q.locais(), len(q.cmd("recentes_listar"))
    vistos = {}
    for caso, (codigo, itens) in casos.items():
        endereco = q.arquivos.endereco(f"ruim {caso}.zip", montar(itens))
        desde = q.marca()
        q.abrir_com(endereco)
        r = q.aviso("resposta", desde, 20, lambda a: a["texto"] == "arquivo_recusado" or a["texto"].startswith(("zip_", "arquivo_")))
        vistos[caso] = r and r["texto"]
        exigir(vistos[caso] == codigo, f"{caso}: esperava {codigo}, veio {vistos[caso]}")
    exigir(q.locais() == antes and len(q.cmd("recentes_listar")) == recentes, "sobrou aba ou recente de um zip recusado")
    sobras = q.nos_dados("invadiu.txt", "atalho.html", "zeros.bin")
    exigir(not sobras, f"ficou no aparelho: {sobras}")
    controle(q.abrir_local(q.arquivos.site()), "o zip bom também não abre")
    return "; ".join(f"{c}: {v}" for c, v in vistos.items())


@prova(S, W, "Permissão só na aba da frente, com origem certa")
def permissao_na_frente(q):
    site = segura(q)
    for especie in ["camera", "microfone", "local"]:
        desde = q.marca()
        pedir_permissao(site.avaliar, especie, especie)
        p = q.aviso("pedido", desde, 10)
        controle(p, f"{especie} na aba da frente não perguntou; a página recebeu {resposta(site.avaliar, especie, 1)}")
        exigir(p["especie"] == especie and p["origem"] == "https://example.com" and p["aba"] == site.aba, str(p))
        q.responder(p, False)
        r = resposta(site.avaliar, especie)
        # Um não basta. Se perguntou de novo, conta quantas vezes a pessoa teria de dizer.
        vezes = 1
        while (outro := q.ultimo("pedido", desde))["pedido"] != p["pedido"] and vezes < 5:
            p, vezes = outro, vezes + 1
            q.responder(p, False)
            r = resposta(site.avaliar, especie, 4)
        exigir(r == "NotAllowedError" and vezes == 1, f"{especie}: a pessoa disse não {vezes} vez(es), e a página recebeu {r}")

    # Agora de trás: um pedido na hora e outro armado enquanto ela ainda estava na frente.
    pedir_permissao(site.avaliar, "camera", "armada", 4000)
    q.abrir(B + "/nada.html")
    desde = q.marca()
    pedir_permissao(site.avaliar, "local", "local de trás")
    pedir_permissao(site.avaliar, "camera", "câmera de trás")
    for chave in ["câmera de trás", "armada"]:
        r = resposta(site.avaliar, chave, 10)
        exigir(r == "NotAllowedError", f"{chave}: {r}")
    # O motor pode segurar a localização enquanto ninguém vê a página, e soltar na volta. Seria uma
    # pergunta velha, que a pessoa não pediu.
    segurou = resposta(site.avaliar, "local de trás", 1)
    exigir(segurou in (None, "NotAllowedError"), f"local pela aba de trás: {segurou}")
    exigir(nega(q, desde), "a aba de trás fez o app perguntar")
    q.pagina("trocar", aba=site.aba)
    exigir(nega(q, desde), "voltar à aba trouxe uma pergunta velha")
    r = resposta(site.avaliar, "local de trás", 8)
    exigir(r == "NotAllowedError", f"local pedido de trás, depois da volta: {r}")
    # Tocou na página: daí em diante o pedido é novo, e pergunta.
    site.tocar()
    desde = q.marca()
    pedir_permissao(site.avaliar, "local", "nova")
    p = q.aviso("pedido", desde, 10)
    exigir(p and p["especie"] == "local" and p["aba"] == site.aba, f"depois do toque na página, o pedido novo não perguntou: {p}")
    q.responder(p, False)
    return f"na frente pergunta com a origem; de trás é negado sem pergunta, e a localização só {'na volta' if segurou is None else 'na hora'}"


@prova(S, W, "Trocar, navegar e fechar cancelam o pedido")
def cancelar_pedido(q):
    vistos = []
    for nome in ["trocar", "navegar", "fechar"]:
        site = segura(q)
        outra = q.abrir(B + "/nada.html", fundo=True)
        desde = q.marca()
        pedir_permissao(site.avaliar, "camera", nome)
        p = q.aviso("pedido", desde, 10)
        controle(p, f"{nome}: a pergunta não apareceu")
        exigir(q.achar("button", "pedido.permitir"), f"{nome}: a pergunta não está na tela")
        if nome == "trocar":
            q.pagina("trocar", aba=outra.aba)
        elif nome == "navegar":
            q.pagina("navegar", aba=site.aba, url=B + "/nada.html")
        else:
            q.pagina("fechar", aba=site.aba)
        exigir(q.aviso("pedidoCancelado", desde, 6, pedido=p["pedido"]), f"{nome}: o pedido continuou de pé")
        exigir(esperar(lambda: not q.ha("button", "pedido.permitir"), 6), f"{nome}: a pergunta continua na tela")
        # Um sim atrasado não pode valer.
        q.pagina("responder", pedido=p["pedido"], sim=True)
        time.sleep(1)
        r = resposta(site.avaliar, nome, 3) if nome == "trocar" else None
        exigir(r in (None, "NotAllowedError") and q.na_frente(), f"{nome}: o sim atrasado valeu ({r}, {q.fora()})")
        vistos.append(nome)
        q.fechar_tudo()
    return ", ".join(vistos) + ": cancelado, e o sim atrasado não vale"


def link(site, endereco):
    site.avaliar(f"""void (document.getElementById('lugar').innerHTML = '<a id="alvo" href="{endereco}">sair</a>')""")


@prova(S, W, "Uma janela por toque")
def uma_janela(q):
    site = q.abrir(A + "/nada.html")
    site.avaliar("""(() => {
      window.tentou = 0;
      document.getElementById('alvo').onclick = () => {
        const abrir = () => { window.tentou++; window.open('/nada.html?janela=' + window.tentou); };
        for (let i = 0; i < 5; i++) abrir();
        window.relogio = setInterval(abrir, 100);
      };
    })()""")
    site.tocar()
    controle(esperar(lambda: len(q.abas()[1]) >= 2, 8), "o toque não abriu janela nenhuma")
    exigir(site.esperar("window.tentou >= 9", 15), "a página parou de tentar")
    ativa, lista = q.abas()
    exigir(len(lista) == 2, f"um toque abriu {len(lista) - 1} janelas")
    # Fechar a janela devolve a vez à página, que ainda está tentando com o mesmo toque.
    q.pagina("fechar", aba=ativa)
    tentou = site.avaliar("window.tentou")
    exigir(site.esperar(f"window.tentou >= {tentou + 12}", 10), "a página parou de tentar")
    exigir(q.abas()[1] == [site.aba], f"abriu de novo sem outro toque: {q.abas()[1]}")
    site.avaliar("clearInterval(window.relogio)")
    site.tocar()
    controle(esperar(lambda: len(q.abas()[1]) == 2, 8), "um segundo toque não abriu a janela dele")
    return "cinco pedidos no toque e um a cada 100 ms: uma janela"


#: O nome que um golpe poria onde a pessoa procura o domínio.
GOLPE = "banco.com.br"


def na_barra(q):
    """O que a barra mostra parada. O campo por baixo dela tem o endereço inteiro, para o leitor de tela."""
    return q.tela.avaliar(f"document.querySelector('{a_vista('[data-campo]')} .dominio')?.textContent ?? ''")


def barra_do_golpe(q, site, abrir):
    """Com um toque, a página abre ao lado um documento chamado `GOLPE`. Devolve o que a barra mostra e o
    endereço que o motor contou."""
    site.avaliar(f"void (document.getElementById('alvo').onclick = () => {{ {abrir} }})")
    desde = q.marca()
    site.tocar()
    nova = q.aviso("pagina", desde, 10, lambda a: a["aba"] != site.aba, titulo=GOLPE)
    controle(nova, "a interface nem soube do título, e assim não o mostraria mesmo com o defeito")
    controle(esperar(lambda: q.abas()[0] == nova["aba"], 6), "o documento não ficou na frente")
    q.parada()
    return na_barra(q), nova["url"]


@prova(S, "Título de janela em branco não vira endereço")
def janela_em_branco(q):
    """A janela em branco não tem domínio, e a barra já mostrou o título no lugar dele."""
    dono, vistos, ruins = urlsplit(A).netloc, [], []
    certos = {dono, "about:blank", q.texto("abas.sem_titulo"), q.texto("endereco.abrindo")}
    # Com `document.write`, o motor pode passar a dizer o endereço de quem escreveu. Sem ele, fica em branco.
    for como, escrever in (("document.write", "j.document.write('<h1>Digite a senha</h1>'); j.document.close()"),
                           ("direto na página", "j.document.body.innerHTML = '<h1>Digite a senha</h1>'")):
        site = q.abrir(A + "/nada.html")
        controle(esperar(lambda: na_barra(q) == dono, 6), f"não sei ler a barra: em um site comum, li {na_barra(q)!r}")
        # O nome chega um pouco depois, quando a aba nova já existe.
        mostra, endereco = barra_do_golpe(q, site, f"const j = window.open(''); {escrever}; j.setTimeout(() => {{ j.document.title = '{GOLPE}' }}, 500)")
        q.fotografar(f"janela-em-branco-{len(vistos) + 1}")
        vistos.append(f"{como}: {mostra!r}, com o motor dizendo {endereco!r}")
        if mostra not in certos:
            ruins.append(como)
    exigir(not ruins, f"a barra devia mostrar um destes, {sorted(certos)}. Mostrou, por {'; por '.join(vistos)}")
    return f"a barra mostra, por {'; por '.join(vistos)}"


@prova(S, "Janela que espera um site não mostra o domínio dele")
def janela_que_espera(q):
    """Um site abre uma janela para outro, que demora ou não tem página, e escreve nela enquanto isso. O motor já
    conta o endereço do outro. No Windows, um site não alcança a janela que abriu."""
    outro, ruins, vistos = urlsplit(B).netloc, [], []

    def abrir(endereco):
        site = q.abrir(A + "/nada.html")
        site.avaliar(f"""void (document.getElementById('lugar').innerHTML =
          '<a id="alvo" target="golpe" rel="opener" href="{endereco}">abrir</a>')""")
        site.tocar()
        controle(esperar(lambda: len(q.abas()[1]) == 2 and q.abas()[0] != site.aba, 8), "a janela não abriu na frente")
        return site

    for quando, espera in (("enquanto o outro não responde", 30), ("depois de ele dizer que não tem página", 3)):
        inicio = len(q.servidor_de_provas.pedidos)
        site = abrir(f"{B}/sem-pagina?espera={espera}")
        controle(esperar(lambda: any(p["caminho"] == "/sem-pagina" for p in q.servidor_de_provas.pedidos[inicio:]), 8), "a janela nem procurou o outro site")
        barras = [na_barra(q)]
        # Sem título: é quando o motor menos avisa que o endereço mudou.
        escrito = site.avaliar("""(() => {
          const j = window.j = window.open('', 'golpe');
          j.document.write('<h1>Digite a senha</h1>'); j.document.close();
          return j.document.body.innerText;
        })()""")
        controle("senha" in (escrito or ""), f"quem abriu a janela não conseguiu escrever nela: {escrito!r}")
        fim = time.monotonic() + 6
        while time.monotonic() < fim:
            barras.append(na_barra(q))
            time.sleep(0.3)
        controle("senha" in (site.avaliar("j.document.body.innerText") or ""), "o que foi escrito não ficou na janela")
        controle(len(q.abas()[1]) == 2 and q.abas()[0] != site.aba and all(barras), f"a janela não ficou na frente o tempo todo: {q.abas()}, e a barra mostrou {barras}")
        q.fotografar(f"janela-que-espera-{len(vistos) + 1}")
        vistos.append(f"{quando}: {sorted(set(barras))}")
        if any(outro in b for b in barras):
            ruins.append(quando)
        q.fechar_tudo()
    abrir(B + "/nada.html")
    controle(esperar(lambda: na_barra(q) == outro, 10), f"nem com a página aberta a barra mostra o domínio dela: {na_barra(q)!r}")
    exigir(not ruins, f"a barra mostrou {outro} com o texto de outro site, {' e '.join(ruins)}. Mostrou {'; '.join(vistos)}")
    return f"a barra mostra, {'; '.join(vistos)}. Com a página aberta, {outro}"


@prova(S, W, "Função desligada também é recusada no plugin")
def desligada_no_plugin(q):
    """A interface esconde o botão, mas quem garante é o app: aqui ninguém passa por ela."""
    fundo = q.abrir(A + "/nada.html", fundo=True)
    q.abrir(B + "/nada.html")
    abertas = q.abas()[0:2]

    def abriu():
        return q.abas()[0:2] != abertas or any(p["dados"].get("de") == "desligada" for p in q.servidor_de_provas.pedidos)

    def suspendeu():
        return q.fechou(lambda a: a["id"] == fundo.alvo)

    for id, comando, dados, fez in (
        ("anonima", "abrir", {"url": A + "/nada.html?de=desligada", "anonima": True}, abriu),
        ("suspender_abas", "suspender", {"aba": fundo.aba}, suspendeu),
    ):
        q.cmd("funcao_ligar", id=id, ligada=False)
        try:
            recusa = q.recusa("plugin:paginas|" + comando, **dados)
            exigir(recusa == "funcao_desligada", f"{comando} com {id} desligada: {recusa}")
            exigir(not esperar(fez, 2), f"{comando} recusou, mas fez assim mesmo")
        finally:
            q.cmd("funcao_ligar", id=id, ligada=True)
        # Espera o efeito aparecer: o que o controle faz não pode chegar no meio do caso seguinte.
        controle(q.recusa("plugin:paginas|" + comando, **dados) is None and esperar(fez, 8), f"{comando} não funciona nem com {id} ligada")
    return "abrir anônima e suspender: recusados e sem efeito, e voltam a funcionar"


@prova(S, W, "Cookies do download só para o servidor certo")
def cookies_do_download(q):
    nome = f"desvio-{secrets.token_hex(4)}.bin"
    s = q.servidor_de_provas
    q.abrir(f"{A}/marcar?nome=a&valor=SEGREDO-A")
    q.abrir(f"{B}/marcar?nome=b&valor=valor-B")
    site = q.abrir(A + "/nada.html")
    inicio, desde = len(s.pedidos), q.marca()
    pedidos, antes = (2, "&antes=sim") if q.BAIXA_COM_OUTRO_PEDIDO else (1, "")
    site.avaliar(f"setTimeout(() => {{ location.href = '/desvia?nome={nome}{antes}' }}, 0)")
    fim = q.aviso("baixa", desde, 20, lambda b: b["estado"] != "andando")
    exigir(fim and fim["estado"] == "pronta", f"o download não terminou: {fim}")
    em_a = [p for p in s.pedidos[inicio:] if p["caminho"] == "/desvia"]
    em_b = [p for p in s.pedidos[inicio:] if p["dados"].get("desvio")]
    controle(len(em_a) == pedidos and "SEGREDO-A" in em_a[-1]["cabecalhos"].get("cookie", ""),
             f"o servidor certo devia receber {pedidos} pedido(s), com o cookie dele: {[p['cabecalhos'].get('cookie') for p in em_a]}")
    exigir(len(em_b) == 1, f"o segundo servidor recebeu {len(em_b)} pedidos")
    levou = em_b[0]["cabecalhos"].get("cookie", "")
    # Nem o segredo, nem o que o desvio acabou de dar, nem o que outra prova deixou no primeiro.
    vazou = [c for c in em_a[-1]["cabecalhos"]["cookie"].split("; ") if c in levou.split("; ")]
    exigir(not vazou and "SEGREDO-A" not in levou and "passo=" not in levou, f"o segundo servidor recebeu: {levou}")
    controle("valor-B" in levou, f"o segundo servidor não recebeu nem o próprio cookie: {levou or 'nada'}")
    exigir(q.soma(fim["nome"]) == resumo(PEQUENO), "o arquivo veio diferente")
    return "cada servidor recebeu só o dele"


@prova(S, W, "Certificado inválido não abre")
def certificado(q):
    s = q.servidor_de_provas
    site = q.abrir(A + "/nada.html")
    controle(esperar(lambda: q.na_tela("PÁGINA BOA"), 12), "a página boa não aparece na tela")
    contatos = s.contatos_ruins

    def deu_erro(desde, quando):
        aviso = q.aviso("pagina", desde, 12, lambda a: a.get("erro")) or q.ultimo("pagina", desde)
        exigir(aviso and aviso.get("erro") == "certificado" and aviso["segura"] is False and aviso["url"].startswith(RUIM),
               f"{quando}: {aviso}")
        exigir(q.achar("heading", "pagina.certificado"), f"{quando}: a interface não explicou")
        return aviso["aba"]

    site.avaliar(f"document.getElementById('lugar').innerHTML = '<a id=alvo href=\"{RUIM}/pagina\">ruim</a>'")
    desde = q.marca()
    site.tocar()
    deu_erro(desde, "por um link")
    exigir(not q.na_tela("PÁGINA BOA") and not q.na_tela("SEGREDO"), "a página anterior continua à vista, com outro endereço na barra")
    desde = q.marca()
    q.pagina("recarregar", aba=site.aba)
    deu_erro(desde, "ao recarregar")

    desde = q.marca()
    voltou = q.pagina("voltar", aba=site.aba)["voltou"]
    boa = q.aviso("pagina", desde, 8, lambda a: a["url"].startswith(A) and not a.get("erro"))
    exigir(voltou and boa and esperar(lambda: q.na_tela("PÁGINA BOA"), 8), f"Voltar não trouxe a página boa: {boa}")

    desde = q.marca()
    nova = q.pagina("abrir", url=RUIM + "/direto")["aba"]
    exigir(deu_erro(desde, "aberto direto") == nova, "o erro veio de outra aba")
    controle(s.contatos_ruins > contatos, "o motor nem procurou o servidor ruim")
    exigir(not s.pedidos_ruins, f"o motor aceitou o certificado e pediu {s.pedidos_ruins}")
    return "por link, ao recarregar e direto; Voltar traz a página boa"


@prova(S, W, "Aba anônima separada e sem rastro")
def anonima(q):
    segredo, comum = "anon" + secrets.token_hex(8), "comum" + secrets.token_hex(8)
    antes = q.perfis()
    ler = "[document.cookie, localStorage.getItem('g') ?? ''].join('|')"

    def visitar(palavra, **opcoes):
        site = q.abrir(f"{A}/nada.html?palavra={palavra}", **opcoes)
        return site

    def guardar(site, palavra):
        site.avaliar(f"""void (document.title = '{palavra}', document.cookie = 'g={palavra}; max-age=9999; path=/',
          localStorage.setItem('g', '{palavra}'))""")

    primeira = visitar(segredo, anonima=True)
    guardar(primeira, segredo)
    segunda = visitar(segredo, anonima=True)
    controle(segunda.avaliar(ler).count(segredo) == 2, "a aba anônima não guardou nada, nem enquanto aberta")
    durante = q.perfis() - antes
    normal = visitar(comum)
    exigir(segredo not in normal.avaliar(ler), f"a aba comum vê os dados da anônima: {normal.avaliar(ler)}")
    guardar(normal, comum)
    controle(esperar(lambda: q.cmd("historico_listar", busca=comum), 10), "nem a aba comum entrou no histórico")

    # Um download anônimo é um arquivo da pessoa, mas o app não pode lembrar dele.
    desde = q.marca()
    primeira.avaliar(f"setTimeout(() => {{ location.href = '/pequeno?nome={segredo}.bin' }}, 0)")
    baixa = q.aviso("baixa", desde, 20, lambda b: b["estado"] != "andando")
    exigir(baixa and baixa["estado"] == "pronta" and baixa["anonima"] is True, f"download anônimo: {baixa}")
    exigir(segredo not in json.dumps([q.cmd("historico_listar"), q.cmd("baixas_listar"), q.cmd("abas_ler")]),
           "o app guardou algo da aba anônima")
    for s in (primeira, segunda):
        q.pagina("fechar", aba=s.aba)
    nova = visitar("nada", anonima=True)
    exigir(segredo not in nova.avaliar(ler), "a anônima seguinte começou com os dados da anterior")
    exigir(comum not in nova.avaliar(ler), "a anônima vê os dados da aba comum")
    q.reabrir()
    q.abrir(A + "/nada.html")

    controle(q.com_a_palavra(comum), "a busca no disco não acha nem o que o histórico guardou")
    controle(durante, f"não vi a pasta do perfil anônimo nascer; havia {sorted(antes)}")
    sem_rastro(q, segredo, durante)
    q.apagar_baixado(baixa["nome"])
    return "a comum não vê, a próxima começa vazia, e nada fica no banco nem no disco" + q.sobre_a_anonima()


def sem_rastro(q, segredo, pastas):
    sobrou = esperar(lambda: not pastas & q.perfis(), q.SOLTA_ANONIMA) is None
    sobras = q.com_a_palavra(segredo)
    exigir(not sobras, f"ficou no disco: {sobras}{q.sobre_a_anonima()}")
    exigir(not sobrou, f"a pasta anônima continua lá: {sorted(pastas & q.perfis())}{q.sobre_a_anonima()}")


@prova(S, W, "Queda com aba anônima aberta não deixa rastro")
def queda_anonima(q):
    """O app some sem se despedir, então só a próxima abertura pode limpar. O motor demora a anotar um
    perfil novo; por isso cair assim que o dado chega ao disco e cair bem depois são casos diferentes."""
    visto = []
    for espera in (0, 15):
        segredo, antes = "anon" + secrets.token_hex(8), q.perfis()
        site = q.abrir(A + "/nada.html", anonima=True)
        site.avaliar(f"void (document.cookie = 'g={segredo}; max-age=9999; path=/', localStorage.setItem('g', '{segredo}'))")
        if q.GRAVA_ANONIMA:
            controle(esperar(lambda: q.com_a_palavra(segredo), q.GRAVA_ANONIMA, 1),
                     "o segredo nem chegou ao disco, então não achar nada não provaria")
        durante = q.perfis() - antes
        controle(durante, f"não vi a pasta do perfil anônimo nascer; havia {sorted(antes)}")
        time.sleep(espera)
        q.matar()
        q.abrir_app()
        visto.append(f"{espera} s{q.sobre_a_anonima()}")
        sem_rastro(q, segredo, durante)
        nova = q.abrir(A + "/nada.html", anonima=True)
        tem = nova.avaliar("[document.cookie, localStorage.getItem('g') ?? ''].join('|')")
        exigir(tem == "|", f"queda depois de {espera} s: a anônima seguinte começou com {tem}")
        q.reabrir()
    return "queda com o dado no disco há " + ", e há ".join(visto)
