"""Provas de que o navegador funciona, pela tela e por fora dela."""

import json
import re
import secrets
import time

from comum.relatorio import controle, exigir
from comum.servidor import A, B, GRANDE, PEQUENO, PORTA, PRIVADO, resumo

from . import aparelho
from .aparelho import arvore, em_downloads, esperar, na_frente, raiz, shell, soma, tecla
from .quati import APP, IDIOMAS
from .roteiro import HTML, ZIP, abrir_com, abrir_local, prova

U = "android-16-uso"
FUNCOES = ["favoritos", "historico", "downloads", "anonima", "player_html", "suspender_abas", "vibracao", "abas"]


def baixar(q, site, caminho, prazo=40):
    """Manda a página ir para um endereço que é arquivo. Devolve o último aviso do download."""
    # Sem toque nenhum, o app para de baixar no décimo, e uma prova gastaria a vez da outra.
    site.tocar("body")
    desde = q.marca()
    site.avaliar(f"setTimeout(() => {{ location.href = {json.dumps(caminho)} }}, 0)")
    return acabou(q, desde, prazo)


def acabou(q, desde, prazo=40):
    return q.aviso("baixa", desde, prazo, lambda b: b["estado"] != "andando")


def no_app():
    return na_frente().startswith(APP)


def voltar_ao_app(q):
    q.lancar()
    exigir(esperar(no_app, 10), "não consegui voltar ao app")


# ------------------------------------------------------------------- pela tela

@prova(U, "Primeira abertura")
def primeira_abertura(q):
    """Precisa ser a primeira: o app acabou de ser instalado."""
    controle(q.cmd("config_ler")["primeiraVez"] is True, "o app recém-instalado não se vê como novo")
    q.ler_idioma()
    exigir(q.achar("heading", "primeira.idioma"), "a escolha do idioma não apareceu")
    aparelho.capturar(q.saida / "01-primeira-idioma.png")
    q.tocar_nome("radio", nome_do_idioma(q, "pt-BR"))
    q.idioma = "pt-BR"
    exigir(q.achar("heading", "primeira.idioma"), "o idioma não mudou na hora")
    q.tocar("button", "primeira.continuar")
    exigir(q.achar("heading", "primeira.busca"), "a escolha da pesquisa não apareceu")
    aparelho.capturar(q.saida / "02-primeira-pesquisa.png")
    q.tocar_nome("radio", "Google")
    q.tocar("button", "primeira.continuar")
    exigir(q.achar("heading", "primeira.pacotes"), "a escolha do pacote não apareceu")
    aparelho.capturar(q.saida / "03-primeira-pacotes.png")
    q.tocar("radio", "pacote.completo")
    exigir(esperar(lambda: q.tela.avaliar("document.querySelector('input[type=radio]:checked')?.value") == "completo", 5),
           "o toque no pacote não marcou")
    q.tocar("button", "primeira.comecar")
    exigir(esperar(lambda: not q.cmd("config_ler")["primeiraVez"], 6), "Começar não terminou a primeira abertura")
    config = q.cmd("config_ler")
    exigir(config["idioma"] == "pt-BR" and config["busca"] == "google", f"não guardou as escolhas: {config}")
    q.reabrir()
    exigir(q.achar("button", "barra.menu"), "ao reabrir, a tela inicial não apareceu")
    exigir(not q.ha("heading", "primeira.idioma"), "ao reabrir, perguntou tudo de novo")
    q.cmd("config_mudar", busca="duckduckgo")
    return "idioma, pesquisa e pacote; não pergunta de novo"


@prova(U, "Abrir site pela barra")
def pela_barra(q):
    s = q.servidor_de_provas
    inicio = len(s.pedidos)
    q.digitar_endereco(f"{A}/nada.html?pela=barra")
    exigir(s.chegou(lambda p: p["dados"].get("pela") == "barra", 15, inicio), "o endereço digitado não abriu")
    exigir(esperar(lambda: "PÁGINA BOA" in arvore(), 12), "a página abriu, mas não aparece na tela")
    exigir(q.achar("button", "endereco.recarregar"), "a barra não mostra a página")
    aparelho.capturar(q.saida / "04-pagina.png")
    r = q.cmd("destino", texto="receita de bolo")
    exigir(r["tipo"] == "pesquisar" and r["url"].startswith("https://duckduckgo.com/"), str(r))
    return "digitado, aberto e visível; texto solto vira pesquisa"


@prova(U, "Voltar passo a passo até sair")
def voltar_ate_sair(q):
    site = q.abrir(A + "/nada.html?passo=1")
    exigir(site.ir(A + "/nada.html?passo=2"), "a segunda página não abriu")
    pid = q.processo()
    q.tocar("button", "barra.menu")
    exigir(q.achar("menuitem", "ajustes.titulo"), "o menu não abriu")
    tecla("BACK")
    exigir(esperar(lambda: not q.ha("menuitem", "ajustes.titulo"), 6), "Voltar não fechou o menu")
    exigir(site.avaliar("location.search") == "?passo=2", "Voltar fechou o menu e também voltou a página")
    tecla("BACK")
    exigir(site.esperar("location.search.startsWith('?passo=1')", 8), "Voltar não voltou a página")
    tecla("BACK")
    exigir(esperar(lambda: q.abas()[0] == 0, 8), "Voltar não foi para a tela inicial")
    exigir(no_app(), "saiu do app antes de passar pela tela inicial")
    tecla("BACK")
    exigir(esperar(lambda: not no_app(), 8), "na tela inicial, Voltar não saiu")
    voltar_ao_app(q)
    exigir(q.processo() == pid and site.aba in q.abas()[1], "sair pelo Voltar perdeu a aba")
    return "menu, página, início, fora; e a aba continua lá"


#: O que cada função põe na tela e o comando que ela precisa recusar quando desligada.
MARCAS = {
    "favoritos": (("menuitem", "favoritos.titulo"), ("favoritos_listar", {})),
    "historico": (("menuitem", "historico.titulo"), ("historico_listar", {})),
    "downloads": (("menuitem", "downloads.titulo"), ("baixas_listar", {})),
    "anonima": (("menuitem", "anonima.nova"), ("plugin:paginas|abrir", {"url": A + "/nada.html", "anonima": True, "fundo": True})),
    "player_html": (("menuitem", "player.menu"), ("recentes_listar", {})),
    "suspender_abas": (None, ("plugin:paginas|suspender", {})),
    "vibracao": (None, None),
    "abas": (("menuitem", "abas.nova"), ("abas_ler", {})),
}


@prova(U, "Cada função desliga e liga sem fechar o app")
def funcoes(q):
    existem = {f["id"] for f in q.cmd("funcoes_listar") if f["disponivel"]}
    exigir(existem == set(FUNCOES), f"as funções mudaram, e esta prova não: {sorted(existem ^ set(FUNCOES))}")
    pid = q.processo()
    # Conta as vibrações sem precisar de motor no emulador.
    q.tela.avaliar("""(() => { const v = navigator.vibrate.bind(navigator);
      window.__vibrou = 0; navigator.vibrate = (x) => { window.__vibrou++; return v(x); } })()""")
    q.abrir(A + "/nada.html")
    fundo = q.abrir(B + "/nada.html", fundo=True).aba

    def conferir(id, ligada):
        def guardada():
            return next(f["ligada"] for f in q.cmd("funcoes_listar") if f["id"] == id)
        esperar(lambda: guardada() is ligada, 4)
        agora = guardada()
        marca, comando = MARCAS[id]
        vibrou = q.tela.avaliar("window.__vibrou")
        q.tocar("button", "barra.menu")
        exigir(q.achar("menuitem", "ajustes.titulo"), "o menu não abriu")
        na_tela = q.ha(*marca) if marca else ligada
        if id == "vibracao":
            na_tela = q.tela.avaliar("window.__vibrou") > vibrou
        dados = {**comando[1], **({"aba": fundo} if id == "suspender_abas" else {})} if comando else None
        recusa = q.recusa(comando[0], **dados) if comando else None
        certo = agora is ligada and na_tela is ligada and recusa == (None if ligada or not comando else "funcao_desligada")
        exigir(certo, f"{id} {'ligada' if ligada else 'desligada'}: guardada {agora}, na tela {na_tela}, recusa {recusa}")

    def mudar(id):
        """O menu já está aberto."""
        q.tocar("menuitem", "funcoes.titulo")
        q.tocar("switch", f"f.{id}.nome")
        tecla("BACK")
        exigir(esperar(lambda: not q.ha("heading", "funcoes.titulo"), 6), "a tela Funções não fechou")

    q.tocar("button", "barra.menu")
    for id in FUNCOES:
        for ligada in (False, True):
            mudar(id)
            conferir(id, ligada)
    tecla("BACK")
    exigir(q.processo() == pid, "o app fechou no meio")
    exigir(not q.tela.avaliar("window.__provas.some((a) => a.tipo === 'caiu')"), "uma página caiu")
    return f"{len(FUNCOES)} funções, pelo mesmo processo"


@prova(U, "Voltar ao padrão religa tudo")
def padrao(q):
    q.cmd("funcao_ligar", id="abas", ligada=False)
    q.reabrir()
    controle(any(f["disponivel"] and not f["ligada"] for f in q.cmd("funcoes_listar")), "nada estava desligado")
    q.menu("funcoes.titulo")
    q.tocar("button", "funcoes.padrao")
    exigir(q.achar("heading", "funcoes.padrao_titulo"), "não pediu confirmação")
    # Há dois botões com este nome; só o da pergunta está ao alcance.
    q.tocar("button", "funcoes.padrao")
    exigir(esperar(lambda: all(f["ligada"] for f in q.cmd("funcoes_listar") if f["disponivel"]), 6), "sobrou função desligada")
    return "com confirmação"


@prova(U, "Download com a função desligada não baixa")
def download_desligado(q):
    q.cmd("funcao_ligar", id="downloads", ligada=False)
    q.reabrir()
    try:
        antes = em_downloads()
        site = q.abrir(A + "/nada.html")
        fim = baixar(q, site, "/lento?nome=desligado.bin")
        exigir(fim and fim["estado"] == "cancelada", f"o download seguiu: {fim}")
        exigir(em_downloads() == antes, f"sobrou arquivo: {sorted(set(em_downloads()) - set(antes))}")
        exigir(q.achar("button", "geral.ligar"), "o app não avisou")
    finally:
        q.cmd("funcao_ligar", id="downloads", ligada=True)
        q.reabrir()
    return "cancelado, sem arquivo, com aviso"


def nome_do_idioma(q, idioma):
    """O mesmo cálculo da interface: cada idioma com o próprio nome."""
    return q.tela.avaliar(f"""(() => {{
      const n = new Intl.DisplayNames('{idioma}', {{ type: 'language' }}).of('{idioma}');
      return n.charAt(0).toLocaleUpperCase('{idioma}') + n.slice(1);
    }})()""")


@prova(U, "Trocar de idioma na hora")
def trocar_idioma(q):
    todos = ["en", "es", "fr", "de", "ru", "pt-BR"]
    faltam = [i for i in todos if not (IDIOMAS / f"{i}.json").exists()]
    exigir(not faltam, f"faltam os textos de {faltam}")
    q.menu("ajustes.titulo")
    q.tela.avaliar("window.__mesma = true")
    titulos = {}
    for idioma in todos:
        q.tocar("button", "ajustes.idioma")
        q.tocar_nome("radio", nome_do_idioma(q, idioma))
        q.idioma = idioma
        q.tocar("button", "geral.fechar")
        exigir(q.achar("heading", "ajustes.titulo"), f"a tela não passou para {idioma}")
        titulos[idioma] = q.texto("ajustes.titulo")
        transborda = sobra(q)
        exigir(not transborda, f"em {idioma}, não cabe na largura: {transborda}")
        aparelho.capturar(q.saida / f"idioma-{idioma}.png")
    exigir(q.tela.avaliar("window.__mesma === true"), "a interface recarregou")
    controle(len(set(titulos.values())) > 3, f"os títulos não mudaram: {titulos}")
    tecla("BACK")
    return ", ".join(titulos.values())


def sobra(q):
    """Controles que passam da largura da tela."""
    return q.tela.avaliar("""[...document.querySelectorAll('button, a, input, label, h1, h2, p')]
      .filter((e) => !e.closest('[inert], .sr-only') && !e.matches('.sr-only') && e.checkVisibility())
      .map((e) => [e, e.getBoundingClientRect()])
      .filter(([, r]) => r.width && (r.left < -1 || r.right > innerWidth + 1))
      .map(([e]) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40)).slice(0, 5)""")


@prova(U, "Telas no claro e no escuro")
def capturas(q):
    q.abrir(A + "/longa.html")
    site = q.abrir(A + "/nada.html")
    q.cmd("favorito_criar", url=A + "/nada.html", titulo="Um site com um nome comprido o bastante para não caber")
    baixar(q, site, "/pequeno?nome=foto das férias.bin")
    menus = ["favoritos.titulo", "historico.titulo", "downloads.titulo", "player.menu", "funcoes.titulo", "ajustes.titulo"]
    brilho, fora = {}, {}
    try:
        for modo, escuro in [("claro", "no"), ("escuro", "yes")]:
            shell(f"cmd uimode night {escuro}")
            quer = "true" if escuro == "yes" else "false"
            exigir(esperar(lambda: q.tela.avaliar("matchMedia('(prefers-color-scheme: dark)').matches") is (quer == "true"), 8),
                   f"a interface não passou para o {modo}")

            def fotografar(nome):
                parada(q)
                aparelho.capturar(q.saida / f"{modo}-{nome}.png")
                brilho[modo, nome] = aparelho.brilho()
                if ruim := sobra(q):
                    fora[f"{modo} {nome}"] = ruim

            q.tocar("button", "barra.menu")
            exigir(q.achar("menuitem", "ajustes.titulo"), "o menu não abriu")
            fotografar("menu")
            tecla("BACK")
            q.tocar_no(botao_de_abas(q))
            exigir(q.achar("button", "abas.nova"), "a grade de abas não abriu")
            fotografar("abas")
            tecla("BACK")
            for chave in menus:
                q.menu(chave)
                titulo = "player.titulo" if chave == "player.menu" else chave
                exigir(q.achar("heading", titulo), f"a tela {chave} não abriu")
                fotografar(chave.split(".")[0])
                tecla("BACK")
                exigir(esperar(lambda: not q.ha("heading", titulo), 6), f"a tela {chave} não fechou")
            q.menu("anonima.nova")
            exigir(q.achar("heading", "anonima.titulo"), "a tela anônima não abriu")
            fotografar("anonima")
            q.tocar_no(botao_de_abas(q))
            q.tocar("button", "abas.nova")
            exigir(esperar(lambda: not q.ha("heading", "anonima.titulo"), 6), "a aba comum continua anônima")
            fotografar("inicio")
            q.pagina("trocar", aba=site.aba)
    finally:
        shell("cmd uimode night no")
    exigir(not fora, f"não cabe na largura: {fora}")
    iguais = [n for n in ("ajustes", "funcoes", "favoritos") if brilho["claro", n] - brilho["escuro", n] < 60]
    exigir(not iguais, f"o escuro não ficou escuro: {iguais}, {brilho}")
    return f"{len(brilho)} capturas"


def botao_de_abas(q):
    """O nome dele leva a conta das abas."""
    no = None
    for n in range(12):
        no = no or q._achar_agora("button", q.texto("abas.botao", n=n))
    exigir(no, "não achei o botão das abas")
    return no


def parada(q):
    """Espera as animações da interface acabarem."""
    esperar(lambda: q.tela.avaliar("document.getAnimations().every((a) => a.playState !== 'running')"), 3)
    time.sleep(0.5)


# ------------------------------------------------------------------- downloads

@prova(U, "Download comum, com progresso")
def download(q):
    site = q.abrir(A + "/nada.html")
    desde = q.marca()
    fim = baixar(q, site, "/grande?nome=grande.bin", 60)
    exigir(fim and fim["estado"] == "pronta", f"não terminou: {fim}")
    meio = [b for b in q.avisos("baixa", desde, id=fim["id"]) if 0 < b["recebido"] < len(GRANDE)]
    exigir(meio and all(b["total"] == len(GRANDE) for b in meio), f"sem progresso: {len(meio)} avisos no meio")
    exigir(fim["recebido"] == len(GRANDE) and soma(fim["nome"]) == resumo(GRANDE), "o arquivo veio diferente")
    exigir(esperar(lambda: any(b["id"] == fim["id"] for b in q.cmd("baixas_listar")), 5), "não entrou na lista do app")
    pequeno = baixar(q, site, "/pequeno?nome=abrir.txt")
    q.pagina("baixa_abrir", id=pequeno["id"])
    exigir(esperar(lambda: not no_app(), 10), "abrir o arquivo pronto não abriu outro app")
    quem = na_frente()
    voltar_ao_app(q)
    return f"50 MB com {len(meio)} avisos de progresso; abre em {quem.split('/')[0]}"


@prova(U, "Cancelar um download")
def cancelar(q):
    site = q.abrir(A + "/nada.html")
    antes, desde = em_downloads(), q.marca()
    site.avaliar("setTimeout(() => { location.href = '/lento?nome=cancelado.bin' }, 0)")
    b = q.aviso("baixa", desde, 15, lambda b: b["recebido"] > 500_000)
    exigir(b, "o download não andou")
    controle(any("cancelado" in n for n in em_downloads()), "o arquivo pela metade nem apareceu, então sumir não provaria nada")
    q.pagina("baixa_cancelar", id=b["id"])
    fim = acabou(q, desde, 10)
    exigir(fim and fim["estado"] == "cancelada", f"não cancelou: {fim}")
    exigir(esperar(lambda: em_downloads() == antes, 6), f"sobrou: {sorted(set(em_downloads()) - set(antes))}")
    return f"cancelado com {b['recebido'] // 1024} KB, sem sobra"


@prova(U, "Nome repetido não apaga o anterior")
def repetido(q):
    site = q.abrir(A + "/nada.html")
    nome = f"igual-{secrets.token_hex(3)}.bin"
    nomes = []
    for _ in range(2):
        fim = baixar(q, site, "/pequeno?nome=" + nome)
        exigir(fim and fim["estado"] == "pronta", f"não terminou: {fim}")
        nomes.append(fim["nome"])
    exigir(len(set(nomes)) == 2, f"o segundo aviso trouxe o nome do primeiro: {nomes}")
    exigir(all(soma(n) == resumo(PEQUENO) for n in nomes), f"faltou um dos dois: {nomes}")
    return " e ".join(nomes)


@prova(U, "Download feito na página, blob e data")
def blob(q):
    site = q.abrir(A + "/arquivos.html")
    vistos = []
    for js, nome in [("baixarBlob(3 * 1024 * 1024, 'do-blob.bin')", "blob"), ("baixarData(60000, 'do-data.bin')", "data")]:
        desde = q.marca()
        certa = site.avaliar(js, 30)
        fim = acabou(q, desde)
        exigir(fim and fim["estado"] == "pronta", f"{nome}: {fim}")
        exigir(soma(fim["nome"]) == certa, f"{nome}: o arquivo veio diferente")
        vistos.append(f"{nome} {fim['recebido']} bytes")
    return "; ".join(vistos)


@prova(U, "Blob com política rígida falha sem travar")
def blob_rigido(q):
    site = q.abrir(A + "/rigida")
    antes, desde = em_downloads(), q.marca()
    site.avaliar("baixarBlob(200000, 'rigido.bin')", 30)
    fim = acabou(q, desde)
    exigir(fim and fim["estado"] == "falhou", f"esperava falhou, veio {fim}")
    exigir(site.avaliar("document.title") == "Arquivos" and em_downloads() == antes, "a página travou ou sobrou arquivo")
    return "avisa que falhou, e a página segue"


@prova(U, "Download que exige estar logado")
def logado(q):
    nome = f"privado-{secrets.token_hex(3)}.bin"
    site = q.abrir(A + "/nada.html")
    site.avaliar("document.cookie = 'sessao=; max-age=0; path=/'")
    q.pagina("limpar_dados")
    controle(site.avaliar("fetch('/privado').then((r) => r.text())").startswith("<title>Login"), "o arquivo sai mesmo sem login")
    site.avaliar("fetch('/entrar').then((r) => r.text())")
    fim = baixar(q, site, "/privado?nome=" + nome)
    exigir(fim and fim["estado"] == "pronta" and soma(fim["nome"]) == resumo(PRIVADO), f"veio outra coisa: {fim}")
    return "o arquivo certo, e não a página de login"


# ------------------------------------------------------------------ a página pede

@prova(U, "Avisos da página")
def avisos(q):
    site = q.abrir(A + "/nada.html")

    def perguntar(js, especie, sim, digitar=None):
        # O toque também renova o limite de avisos por minuto.
        site.tocar()
        desde = q.marca()
        site.avaliar(f"void (delete window.r, setTimeout(() => {{ window.r = {{ v: {js} }} }}, 0))")
        p = q.aviso("pedido", desde, 8)
        exigir(p and p["especie"] == especie and p["origem"] == A, f"{js}: {p}")
        if digitar:
            exigir(q.achar("textbox", "pedido.resposta"), "a pergunta não tem onde responder")
            esperar(lambda: q.tela.avaliar("document.activeElement?.tagName") == "INPUT", 5)
            shell(f"input text {digitar}")
        q.responder(p, sim)
        exigir(site.esperar("!!window.r", 8), f"{js}: a página não recebeu a resposta")
        return site.avaliar("window.r.v ?? null")

    exigir(perguntar("alert('oi') ?? 'seguiu'", "aviso", True) == "seguiu", "a página não seguiu depois do aviso")
    exigir(perguntar("confirm('pode?')", "confirma", True) is True, "o sim não chegou")
    exigir(perguntar("confirm('pode?')", "confirma", False) is False, "o não não chegou")
    dito = perguntar("prompt('nome?', '')", "pergunta", True, "quati")
    exigir(dito == "quati", f"a resposta digitada chegou como {dito}")

    # Sair da página: a pergunta aparece, e a pessoa decide.
    site.tocar()
    site.avaliar("onbeforeunload = (e) => { e.preventDefault(); return 'x' }")
    for sim in (False, True):
        desde = q.marca()
        q.pagina("navegar", aba=site.aba, url=B + "/nada.html")
        p = q.aviso("pedido", desde, 8, especie="sairDaPagina")
        exigir(p, "não perguntou antes de sair da página")
        q.responder(p, sim)
        if sim:
            exigir(site.esperar(f"location.origin === '{B}'", 8), "Sair não saiu")
        else:
            time.sleep(1)
            exigir(site.avaliar("location.origin") == A, "Ficar não ficou")

    # Sem toque, uma página que insiste para de perguntar, e não prende ninguém.
    site.tocar()
    desde = q.marca()
    site.avaliar("void setTimeout(() => { for (window.n = 0; window.n < 6; window.n++) alert(window.n); window.fim = true }, 0)")
    respondidos = 0
    while p := q.aviso("pedido", desde, 3, lambda p: p["texto"] == str(respondidos)):
        q.pagina("responder", pedido=p["pedido"], sim=True)
        respondidos += 1
    exigir(respondidos == 3 and site.esperar("window.fim === true", 5), f"apareceram {respondidos} avisos de 6, sem toque")
    return "aviso, confirma, pergunta e sair; de 6 avisos seguidos, 3 aparecem"


@prova(U, "Suspender e voltar")
def suspender(q):
    site = q.abrir(A + "/nada.html")
    exigir(site.ir(A + "/longa.html"), "a página longa não abriu")
    site.avaliar("window.peso = new Uint8Array(120 * 1024 * 1024).fill(7); scrollTo(0, 2500)")
    exigir(site.esperar("Math.abs(scrollY - 2500) < 3", 5), "a página não rolou")
    q.pagina("suspender", aba=site.aba)
    time.sleep(0.5)
    exigir(site.vale("!!window.peso"), "a aba da frente suspendeu")
    q.abrir(B + "/nada.html")
    antes = memoria_das_paginas()
    q.pagina("suspender", aba=site.aba)
    exigir(esperar(lambda: not any("/longa.html" in a["url"] for a in q._alvos()), 6), "a aba suspensa continua viva")
    esperar(lambda: antes - memoria_das_paginas() > 80, 15, 1)
    depois = memoria_das_paginas()
    q.pagina("trocar", aba=site.aba)
    volta = q.site(site.aba, lambda u: "/longa.html" in u)
    exigir(volta.esperar("Math.abs(scrollY - 2500) < 60", 8), f"voltou em outra altura: {volta.avaliar('scrollY')}")
    exigir(volta.avaliar("typeof window.peso") == "undefined", "não era uma página refeita")
    exigir(q.pagina("voltar", aba=site.aba)["voltou"] and volta.esperar("location.pathname === '/nada.html'", 8), "perdeu o histórico da aba")
    exigir(antes - depois > 80, f"a memória não caiu: {antes} MB antes, {depois} MB depois")
    return f"mesma altura e histórico; páginas de {antes} para {depois} MB"


def memoria_das_paginas():
    """Os processos que desenham páginas são do sistema, e só o administrador do emulador os mede."""
    texto = raiz("for p in $(ps -A -o PID,NAME | grep sandboxed_process | awk '{print $1}'); do "
                 "grep ^Pss: /proc/$p/smaps_rollup; done")
    return sum(int(n) for n in re.findall(r"^Pss:\s+(\d+)", texto, re.M)) // 1024


@prova(U, "Abrir em segundo plano")
def fundo(q):
    frente = q.abrir(A + "/nada.html")
    desde = q.marca()
    tras = q.abrir(A + "/arquivos.html", fundo=True)
    exigir(q.abas()[0] == frente.aba, "a aba da frente mudou")
    exigir(q.aviso("pagina", desde, 8, aba=tras.aba, titulo="Arquivos"), "a aba de trás não disse o título")
    larguras = frente.avaliar("innerWidth"), tras.avaliar("innerWidth")
    exigir(larguras[0] == larguras[1] > 0, f"largura na frente e atrás: {larguras}")
    exigir(tras.aba in q.abas()[1] and q.achar_nome("button", q.texto("abas.botao", n=2)), "a interface não contou a aba")
    return f"carrega com {larguras[1]} de largura, sem trocar de aba"


def cor_do_meio(q, imagem):
    """`[largura, altura, vermelho, verde, azul]`. Quem abre a imagem é a própria interface."""
    return q.tela.avaliar(f"""new Promise((ok, nao) => {{
      const i = new Image();
      i.onerror = () => nao(new Error('imagem estragada'));
      i.onload = () => {{
        const c = Object.assign(document.createElement('canvas'), {{ width: i.width, height: i.height }}).getContext('2d');
        c.drawImage(i, 0, 0);
        ok([i.width, i.height, ...c.getImageData(i.width / 2, i.height / 2, 1, 1).data.slice(0, 3)]);
      }};
      i.src = {json.dumps(imagem)};
    }})""")


def parecida(cor, certa):
    return all(abs(a - b) < 40 for a, b in zip(cor, certa))


@prova(U, "Foto da aba")
def foto(q):
    site = q.abrir(A + "/longa.html")
    vistas = []
    for altura, certa in [(0, (220, 30, 30)), (2400, (30, 180, 30))]:
        site.avaliar(f"scrollTo(0, {altura}); new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))")

        def tirar():
            imagem = q.pagina("foto", aba=site.aba, largura=320)["foto"]
            medida = cor_do_meio(q, imagem) if imagem else None
            return medida if medida and parecida(medida[2:], certa) else (vistas.append(medida) and None)
        medida = esperar(tirar, 4)
        exigir(medida, f"rolada em {altura}, a foto mostra {vistas[-1:]}, e não {certa}")
        exigir(medida[0] == 320, f"largura {medida[0]}")
    q.abrir(B + "/nada.html")
    exigir(q.pagina("foto", aba=site.aba, largura=320)["foto"] == "", "fotografou uma aba que não está na tela")
    return f"{medida[0]}x{medida[1]}, da parte que está na tela"


@prova(U, "Ícone do site")
def icone(q):
    desde = q.marca()
    site = q.abrir(A + "/longa.html")
    i = q.aviso("icone", desde, 12, aba=site.aba)
    exigir(i and i["dados"].startswith("data:image/png;base64,"), f"sem ícone: {str(i)[:100]}")
    largura, altura, *cor = cor_do_meio(q, i["dados"])
    exigir(max(largura, altura) <= 64 and parecida(cor, (200, 90, 20)), f"{largura}x{altura}, cor {cor}")
    return f"{largura}x{altura}"


@prova(U, "Erros de rede com nome certo")
def erros(q):
    def abrir(url, prazo=30):
        desde = q.marca()
        aba = q.pagina("abrir", url=url)["aba"]
        fim = q.aviso("pagina", desde, prazo, lambda a: a.get("erro"), aba=aba)
        return aba, fim and fim["erro"]

    vistos = {"nome que não existe": abrir("http://nao-existe.quati.invalid/")[1]}
    exigir(vistos["nome que não existe"] == "nao_encontrado", str(vistos))
    exigir(q.achar("heading", "pagina.nao_encontrado"), "a interface não explicou o endereço que não existe")
    vistos["servidor parado"] = abrir("http://localhost:8098/")[1]
    exigir(vistos["servidor parado"] == "falhou", str(vistos))
    casa = f"http://10.0.2.2:{PORTA}/nada.html"
    try:
        shell("cmd connectivity airplane-mode enable")
        exigir(esperar(lambda: "Active default network: none" in shell("dumpsys connectivity"), 20, 0.5), "o emulador não ficou sem rede")
        aba, vistos["modo avião"] = abrir(casa)
        exigir(vistos["modo avião"] == "sem_internet", str(vistos))
        exigir(q.achar("heading", "pagina.sem_internet"), "a interface não explicou a falta de internet")
        aparelho.capturar(q.saida / "sem-internet.png")
    finally:
        shell("cmd connectivity airplane-mode disable")
        voltou = esperar(lambda: "Active default network: none" not in shell("dumpsys connectivity"), 40, 0.5)
    exigir(voltou, "a rede do emulador não voltou")

    def tentar():
        desde = q.marca()
        q.tocar("button", "pagina.tentar")
        fim = q.aviso("pagina", desde, 8, lambda a: a.get("erro") or not a["carregando"] and a["titulo"], aba=aba)
        return fim and not fim.get("erro") and fim["titulo"] == "Página boa"
    exigir(esperar(tentar, 30, 1), "com a rede de volta, tentar de novo não abriu")
    return ", ".join(f"{n}: {v}" for n, v in vistos.items()) + "; volta com a rede"


# ------------------------------------------------------------------- HTML da pessoa

@prova(U, "HTML local completo")
def html_local(q):
    s = q.servidor_de_provas
    dona = abrir_local(q, q.arquivos.site(), ZIP)
    exigir(dona.esperar("!!window.carregou", 10), "o módulo da página não rodou")
    achou = dona.avaliar("window.carregou")
    certo = {"modulo": "modulo", "estilo": "estilo", "fonte": 1, "dados": "SEGREDO LOCAL", "figuras": [96, 96]}
    exigir(achou == certo, f"carregou {achou}")
    exigir(dona.avaliar("decodeURIComponent(location.pathname)") == "/página #1.html", "o nome com acento e # se perdeu")
    recente = q.cmd("recentes_listar")[0]
    exigir(recente["nome"] == "site de prova.zip", f"nome nos recentes: {recente['nome']}")
    aparelho.capturar(q.saida / "html-local.png")
    inicio = len(s.pedidos)
    dona.tocar()
    p = s.chegou(lambda p: p["dados"].get("veio") == "do-arquivo", 10, inicio)
    exigir(p, "o link para a internet não abriu")
    exigir("local.quati" not in json.dumps(p["cabecalhos"]), f"o site soube do endereço do arquivo: {p['cabecalhos']}")
    exigir(esperar(lambda: q.abas()[0] not in (0, dona.aba), 6), "o site abriu dentro da aba do arquivo")
    exigir(dona.avaliar("document.title") == "Site da pessoa", "a aba do arquivo mudou")
    aba = q.cmd("recente_abrir", id=recente["id"])["aba"]
    exigir(aba in q.abas()[1], "não reabriu pelos recentes")
    return "imagem, fonte, módulo, fetch e nomes difíceis; link abre em aba comum"


@prova(U, "Abrir com, com o app fechado e aberto")
def abrir_com_outro_app(q):
    endereco = q.arquivos.simples()
    quantos = len(q.cmd("recentes_listar"))
    q.matar()
    abrir_com(endereco, HTML)
    q.conectar()
    site = q.local()
    exigir(site and site.avaliar("document.title") == "Outro arquivo", "com o app fechado, o arquivo não abriu")
    exigir(len(q.cmd("recentes_listar")) == quantos + 1, "entrou nos recentes mais de uma vez, ou nenhuma")
    abrir_local(q, endereco, HTML)
    exigir(len(q.locais()) == 2, f"com o app aberto, há {len(q.locais())} abas de arquivo")

    # Pela lista de apps recentes, o Android repete o pedido com esta marca. O arquivo já foi entregue.
    q.matar()
    abrir_com(endereco, HTML, "-f 0x00100000")
    q.conectar()
    time.sleep(2)
    exigir(not q.locais() and len(q.cmd("recentes_listar")) == quantos + 2, "abriu o arquivo de novo sozinho")
    return "abre nos dois casos e não repete"


@prova(U, "Escolher arquivo pelo botão")
def escolher_arquivo(q):
    q.arquivos.simples()
    q.menu("player.menu")
    q.tocar("button", "player.abrir")

    def seletor():
        return "documentsui" in na_frente().lower()
    exigir(esperar(seletor, 10), f"o seletor do Android não abriu: {na_frente()}")
    tecla("BACK")
    exigir(esperar(no_app, 8), "desistir não voltou ao app")
    exigir(not q.locais() and q.achar("button", "player.abrir"), "desistir abriu algo ou travou o botão")
    q.tocar("button", "player.abrir")
    exigir(esperar(seletor, 10), "na segunda vez, o seletor não abriu")
    achou = aparelho.tocar_na_tela(texto="outro arquivo")
    if not achou:
        aparelho.capturar(q.saida / "seletor.png")
    exigir(achou, "o arquivo não aparece no seletor")
    site = q.local()
    exigir(site and site.avaliar("document.title") == "Outro arquivo", "o arquivo escolhido não abriu")

    shell(f"truncate -s 201M {aparelho.PASTA}/enorme.zip")
    enorme = aparelho.na_colecao("enorme.zip")
    exigir(enorme, "o Android não listou o arquivo enorme")
    desde = q.marca()
    abrir_com(enorme, ZIP)
    recusa = q.aviso("resposta", desde, 30, lambda a: a["texto"].startswith(("arquivo_", "zip_")))
    shell(f"rm -f {aparelho.PASTA}/enorme.zip")
    exigir(recusa and recusa["texto"] == "arquivo_grande", f"arquivo de 201 MB: {recusa}")
    return "desistir não quebra; escolher abre; 201 MB é recusado"


@prova(U, "Atualizar o motor abre a loja")
def motor(q):
    codigo = q.recusa("plugin:paginas|motor_atualizar")
    if codigo is None:
        exigir(esperar(lambda: not no_app(), 10), "aceitou, mas nada abriu")
        quem = na_frente().split("/")[0]
        voltar_ao_app(q)
        return f"abriu em {quem}"
    # Este emulador não tem a loja. Sem navegador também, recusar é o certo.
    exigir(codigo == "sem_suporte" and no_app(), f"recusou com {codigo}")
    return "sem loja nem navegador neste emulador, e o app diz isso"


@prova(U, "Limpar dados apaga mesmo")
def limpar(q):
    s = q.servidor_de_provas
    site = q.abrir(A + "/nada.html")
    entrar = "fetch('/entrar').then(() => localStorage.setItem('sobra', 'sim'))"
    ver = "fetch('/nada.html?ver=' + Math.random(), { cache: 'no-store' }).then(() => localStorage.getItem('sobra'))"

    def cookie():
        return next(p for p in reversed(s.pedidos) if "ver" in p["dados"])["cabecalhos"].get("cookie", "")
    site.avaliar(entrar)
    controle(site.avaliar(ver) == "sim" and "sessao" in cookie(), "o login não ficou guardado nem antes de limpar")
    q.menu("ajustes.titulo")
    q.tocar("button", "limpar.titulo")
    exigir(q.achar("switch", "limpar.sites"), "a janela de limpar não abriu")
    aparelho.capturar(q.saida / "limpar.png")
    q.tocar("radio", "limpar.tudo")
    for chave in ("limpar.historico", "limpar.sites"):
        if not marcada(q, chave):
            q.tocar("switch", chave)
    q.tocar("button", "geral.apagar")
    exigir(esperar(lambda: "sessao" not in (site.avaliar(ver) and "" or cookie()), 10, 0.5), "o cookie continua")
    exigir(site.avaliar(ver) is None, "o que o site guardou continua")
    exigir(esperar(lambda: not q.cmd("historico_listar"), 5), "o histórico continua")
    q.reabrir()
    site = q.abrir(A + "/nada.html")
    exigir(site.avaliar(ver) is None and "sessao" not in cookie(), "voltou depois de fechar o app")
    return "cookies, dados dos sites e histórico, e não voltam"


def marcada(q, chave):
    no = q.achar("switch", chave)
    objeto = q.tela.pedir("DOM.resolveNode", backendNodeId=no)["object"]["objectId"]
    return q.tela.pedir("Runtime.callFunctionOn", objectId=objeto, returnByValue=True,
                        functionDeclaration="function () { return this.checked }")["result"]["value"]


# ------------------------------------------------------------- tela refeita e quedas

MUDANCAS = {
    "tema escuro": ("cmd uimode night yes", "cmd uimode night no"),
    "letra grande": ("settings put system font_scale 1.3", "settings put system font_scale 1.0"),
    "tamanho da tela": ("wm density 480", "wm density reset"),
    # Troca recursos do sistema: é o caso em que o Android refaz a tela mesmo com tudo tratado.
    "botões de navegação": (
        "cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton",
        "cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.gestural",
    ),
    "não manter telas": ("settings put global always_finish_activities 1", "settings put global always_finish_activities 0"),
}


@prova(U, "Android refaz a tela sem perder abas")
def tela_refeita(q):
    primeira, segunda = q.abrir(A + "/nada.html"), q.abrir(B + "/nada.html")
    frente = q.abrir(A + "/longa.html")
    lista = [primeira.aba, segunda.aba, frente.aba]
    refeitas = []
    for nome, (fazer, desfazer) in MUDANCAS.items():
        # A letra e a densidade mudam a altura da página, então a conta é a faixa de cor que está na tela.
        q.site(frente.aba, lambda u: "/longa.html" in u).avaliar("scrollTo(0, 3000)")
        q.tela.avaliar("window.__mesma = true")
        pid = q.processo()
        try:
            shell(fazer)
            if nome == "não manter telas":
                tecla("HOME")
                esperar(lambda: not no_app(), 6)
                voltar_ao_app(q)
            time.sleep(1.5)
            q.conectar()
            exigir(q.processo() == pid, f"{nome}: o app fechou")
            # Tela refeita traz uma interface nova, que não tem a nossa marca.
            if not q.tela.avaliar("window.__mesma === true"):
                refeitas.append(nome)
            ativa, agora = q.abas()
            exigir(ativa == frente.aba and agora == lista, f"{nome}: abas {agora}, na frente {ativa}; eram {lista}")
            site = q.site(frente.aba, lambda u: "/longa.html" in u)
            exigir(site.esperar("scrollY > 2000 && scrollY < 4000", 8), f"{nome}: a rolagem foi para {site.avaliar('scrollY')}")
        finally:
            shell(desfazer)
        time.sleep(1.5)
        q.conectar()
    # Depois de tudo, o que depende da tela ainda responde.
    site = q.site(frente.aba, lambda u: "/longa.html" in u)
    fim = baixar(q, site, "/pequeno?nome=depois.bin")
    exigir(fim and fim["estado"] == "pronta", f"download depois: {fim}")
    site.tocar("body")
    desde = q.marca()
    site.avaliar("void setTimeout(() => { window.r = confirm('ainda?') }, 0)")
    p = q.aviso("pedido", desde, 8)
    exigir(p, "a página pergunta e nada aparece")
    q.responder(p, True)
    exigir(site.esperar("window.r === true", 6), "a resposta não chega à página")
    tecla("BACK")
    exigir(esperar(lambda: q.abas()[0] == 0, 8), "o Voltar parou de responder")
    controle(refeitas, "nenhuma das mudanças fez o Android refazer a tela")
    return f"{len(MUDANCAS)} mudanças; a tela foi refeita em: {', '.join(refeitas)}"


@prova(U, "Site que quebra não derruba o app")
def site_quebra(q):
    site = q.abrir(A + "/nada.html")
    pid, desde = q.processo(), q.marca()
    site.sessao.mandar("Page.crash")
    exigir(q.aviso("caiu", desde, 12, aba=site.aba), "o app não soube da queda")
    exigir(q.processo() == pid, "o app fechou junto")
    exigir(q.achar("heading", "pagina.caiu"), "a interface não explicou")
    aparelho.capturar(q.saida / "pagina-caiu.png")
    q.tocar("button", "pagina.abrir_de_novo")
    exigir(q.site(0, lambda u: "/nada.html" in u).avaliar("document.title") == "Página boa", "não abriu de novo")
    return "avisa, segue aberto e abre de novo"


@prova(U, "Marca de reabertura não se forja")
def marca_forjada(q):
    q.matar()
    q.abrir_app("--ez reabriu true")
    exigir(q.pagina("informacoes")["reabriu"] is False, "outro app convenceu o Quati de que ele tinha caído")
    return "o controle é a prova seguinte, em que a marca aparece"


@prova(U, "Interface que quebra reabre com freio")
def interface_quebra(q):
    """Por último: derruba o app quatro vezes."""
    def derrubar():
        """O número do processo novo, ou vazio se ele não voltou."""
        pid = q.processo()
        q.tela.mandar("Page.crash")
        exigir(esperar(lambda: q.processo() != pid, 15), "a interface não caiu")
        novo = esperar(lambda: (p := q.processo()) and p != pid and p, 8)
        if novo:
            q.conectar()
        return novo

    vezes = []
    for i in range(3):
        exigir(derrubar(), f"na queda {i + 1}, o app não voltou")
        vezes.append(time.monotonic())
        exigir(q.pagina("informacoes")["reabriu"] is True, "voltou sem saber que tinha caído")
        exigir(q.achar("button", "barra.menu"), "voltou sem a tela inicial")
        if i == 0:
            exigir(not derrubar(), "caiu logo em seguida e reabriu sem esperar os 10 segundos")
            q.abrir_app()
        time.sleep(max(0, 11 - (time.monotonic() - vezes[-1])))
    exigir(not derrubar(), "reabriu pela quarta vez em dez minutos")
    q.abrir_app()
    exigir(q.achar("button", "barra.menu"), "depois do freio, abrir à mão não funciona")
    return "volta três vezes, nunca antes de 10 s, e para na quarta"
