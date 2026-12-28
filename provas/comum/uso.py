"""Uso do dia a dia: o que vale igual no Android e no Windows."""

import json
import re
import secrets
import time
from urllib.parse import quote

from .qoto import IDIOMAS, PADRAO, a_vista, esperar
from .relatorio import Reprovou, controle, exigir
from .roteiro import U, W, contar_sons, esperar_saida, prova, saida_de_som, sons
from .servidor import A, B, PEQUENO, PRIVADO, resumo

def baixar(q, site, caminho, prazo=40):
    """Manda a página ir para um endereço que é arquivo. Devolve o último aviso do download, que pode ser de
    um que não acabou no prazo, ou `None` se nenhum começou."""
    # Sem toque nenhum, o app para de baixar no décimo, e uma prova gastaria a vez da outra.
    site.tocar("body")
    desde = q.marca()
    site.avaliar(f"setTimeout(() => {{ location.href = {json.dumps(caminho)} }}, 0)")
    return acabou(q, desde, prazo)


def acabou(q, desde, prazo=40):
    return q.aviso("baixa", desde, prazo, lambda b: b["estado"] != "andando") or q.ultimo("baixa", desde)


FUNCOES = ["favoritos", "historico", "downloads", "anonima", "player_html", "suspender_abas", "vibracao", "efeitos_sonoros",
           "barra_some", "abas"]
#: A única que nasce desligada em todos os pacotes: som, só quando a pessoa pede.
NASCEM_DESLIGADAS = {"efeitos_sonoros"}


#: O estilo e o tema em uso e o que a pessoa vê mudar com eles: a letra e a cor da pergunta, e o botão principal.
VISUAL = """(() => {
  const { estilo, tema } = document.documentElement.dataset, folha = document.querySelector('[role=dialog]');
  const h = getComputedStyle(folha.querySelector('h1')), b = getComputedStyle([...folha.querySelectorAll('footer button')].at(-1));
  return [estilo, tema, [h.fontFamily.split(',')[0], h.color, b.borderRadius, b.backgroundColor].join(' ')];
})()"""
#: As barras à vista, com quantos botões cada uma tem. Na frente da folha, mas sem toque: ali elas só mostram a escolha.
BARRAS = f"""[...document.querySelectorAll('{a_vista("[data-barra]")}')].map((e) => {{
  const botoes = [...e.querySelectorAll('button')], r = (e.querySelector('[data-campo]') ?? botoes[0])?.getBoundingClientRect();
  const folha = document.querySelector('[role=dialog]'), altura = (x) => +getComputedStyle(x).zIndex;
  return r && r.top >= 0 && r.bottom <= innerHeight && (!folha || altura(e) > altura(folha)) && [e.dataset.barra, botoes.length];
}}).filter(Boolean).sort()"""


@prova(U, W, "Primeira abertura")
def primeira_abertura(q):
    """Precisa ser a primeira: o app acabou de ser instalado."""
    controle(q.cmd("config_ler")["primeiraVez"] is True, "o app recém-instalado não se vê como novo")

    def passo(nome, *marcadas):
        exigir(q.achar("heading", f"primeira.{nome}"), f"o passo “{q.texto(f'primeira.{nome}')}” não apareceu")
        for chave in marcadas:
            exigir(q.marcada("radio", chave), f"no passo “{q.texto(f'primeira.{nome}')}”, “{q.texto(chave)}” não veio marcado")

    def escolher(chave, js, certo):
        """Toca na opção, e a própria tela tem de mudar, ainda neste passo."""
        q.tocar("radio", chave)
        exigir(esperar(lambda: certo(q.tela.avaliar(js)), 5), f"toquei em “{q.texto(chave)}”, e a tela ficou com {q.tela.avaliar(js)}")
        return q.tela.avaliar(js)

    q.ler_idioma()
    passo("idioma")
    q.fotografar("01-primeira-idioma")
    q.tocar_nome("radio", nome_do_idioma(q, "pt-BR"))
    q.idioma = "pt-BR"
    exigir(q.achar("heading", "primeira.idioma"), "o idioma não mudou na hora")
    q.tocar("button", "primeira.continuar")

    passo("estilo", "estilo.vidro", "tema.sistema")
    q.parada()
    exigir(not q.tela.avaliar(BARRAS), f"as barras apareceram antes do passo delas: {q.tela.avaliar(BARRAS)}")
    vistos = {}
    for estilo in ("estudio", "pontos", "vidro", "console"):
        for tema in ("claro", "escuro"):
            escolher("estilo." + estilo, VISUAL, lambda v: v[0] == estilo)
            vistos[estilo, tema] = escolher("tema." + tema, VISUAL, lambda v: v[1] == tema)[2]
    exigir(len(set(vistos.values())) == len(vistos), f"duas escolhas de estilo e tema deixaram a tela igual: {vistos}")
    q.fotografar("02-primeira-estilo")
    q.tocar("button", "primeira.continuar")

    passo("barra", "aparencia.dividida", "aparencia.classica")
    junta = q.tela.avaliar("matchMedia('(orientation: landscape), (min-width: 900px)').matches")

    def lados(*quais):
        return lambda vistas: [lado for lado, _ in vistas] == [*quais]
    escolher("aparencia.cima", BARRAS, lados("cima"))
    escolher("aparencia.dividida", BARRAS, lados("cima") if junta else lados("baixo", "cima"))
    cheia = escolher("aparencia.baixo", BARRAS, lados("baixo"))[0][1]
    q.fotografar("03-primeira-barra")
    escolher("aparencia.enxuta", BARRAS, lambda vistas: vistas and vistas[0][1] < cheia)
    q.tocar("button", "primeira.continuar")

    passo("busca")
    exigir(esperar(lambda: not q.tela.avaliar(BARRAS), 5), f"as barras continuaram na frente depois do passo delas: {q.tela.avaliar(BARRAS)}")
    q.fotografar("04-primeira-pesquisa")
    q.tocar_nome("radio", "Google")
    q.tocar("button", "primeira.continuar")

    passo("pacotes", "pacote.simples")
    q.fotografar("05-primeira-pacotes")
    q.tocar("radio", "pacote.completo")
    exigir(esperar(lambda: q.marcada("radio", "pacote.completo"), 5), "o toque no pacote não marcou")
    q.tocar("button", "primeira.comecar")
    exigir(esperar(lambda: not q.cmd("config_ler")["primeiraVez"], 6), "Começar não terminou a primeira abertura")

    escolhas = {"idioma": "pt-BR", "estilo": "console", "tema": "escuro", "barra": "baixo", "organizacao": "enxuta", "busca": "google"}
    for quando in ("depois de Começar", "depois de reabrir"):
        exigir(q.achar("button", "barra.menu"), f"{quando}, a tela inicial não apareceu")
        exigir(not q.ha("heading", "primeira.idioma"), f"{quando}, perguntou tudo de novo")
        config = q.cmd("config_ler")
        exigir(config | escolhas == config, f"{quando}, as escolhas não ficaram: escolhi {escolhas}, e ficou {config}")

        def na_tela():
            return [q.tela.avaliar("[document.documentElement.dataset.estilo, document.documentElement.dataset.tema]"), [lado for lado, _ in q.tela.avaliar(BARRAS)]]
        exigir(esperar(lambda: na_tela() == [["console", "escuro"], ["baixo"]], 6), f"{quando}, a tela não tem as escolhas: {na_tela()}")
        if quando == "depois de Começar":
            q.reabrir()

    # Quem tem pressa sai no primeiro passo.
    q.mudar_config(**PADRAO, primeiraVez=True)
    q.tocar("button", "primeira.pular")
    exigir(esperar(lambda: not q.ha("heading", "primeira.idioma") and not q.cmd("config_ler")["primeiraVez"], 6), "Pular tudo não encerrou a primeira abertura")
    exigir(q.achar("button", "barra.menu"), "depois de Pular tudo, a tela inicial não apareceu")
    return f"cinco passos; {len(vistos)} visuais e as barras mudam na própria tela; tudo continua depois de reabrir; Pular tudo encerra"


@prova(U, W, "Abrir site pela barra")
def pela_barra(q):
    s = q.servidor_de_provas
    inicio = len(s.pedidos)
    endereco = f"{A}/nada.html?pela=barra"
    q.digitar_endereco(endereco)
    exigir(s.chegou(lambda p: p["dados"].get("pela") == "barra", 15, inicio), f"digitei {endereco}, e o servidor recebeu {s.recebidos(inicio)}")
    exigir(esperar(lambda: q.na_tela("PÁGINA BOA"), 12), "a página abriu, mas não aparece na tela")
    exigir(q.achar("button", "endereco.recarregar"), "a barra não mostra a página")
    q.fotografar("06-pagina")
    r = q.cmd("destino", texto="receita de bolo")
    exigir(r["tipo"] == "pesquisar" and r["url"].startswith("https://duckduckgo.com/"), str(r))
    return "digitado, aberto e visível; texto solto vira pesquisa"


#: O que cada função põe na tela e o comando que ela precisa recusar quando desligada.
MARCAS = {
    "favoritos": (("menuitem", "favoritos.titulo"), ("favoritos_listar", {})),
    "historico": (("menuitem", "historico.titulo"), ("historico_listar", {})),
    "downloads": (("menuitem", "downloads.titulo"), ("baixas_listar", {})),
    "anonima": (("menuitem", "anonima.nova"), ("plugin:paginas|abrir", {"url": A + "/nada.html", "anonima": True, "fundo": True})),
    "player_html": (("menuitem", "player.menu"), ("recentes_listar", {})),
    "suspender_abas": (None, ("plugin:paginas|suspender", {})),
    "vibracao": (None, None),
    "efeitos_sonoros": (None, ("sons_listar", {})),
    "barra_some": (None, None),
    "abas": (("menuitem", "abas.nova"), ("abas_ler", {})),
}


def funcoes_agora(q):
    """`{id: ligada}`, só das que já existem."""
    return {f["id"]: f["ligada"] for f in q.cmd("funcoes_listar") if f["disponivel"]}


def fechar_menu(q):
    q.recuar()
    exigir(esperar(lambda: not q.ha("menuitem", "ajustes.titulo"), 6), "o menu não fechou")


def abrir_menu(q):
    q.tocar("button", "barra.menu")
    exigir(q.achar("menuitem", "ajustes.titulo"), "o menu não abriu")


def faz_som(q):
    """Fecha e abre o menu, e diz se o app mandou tocar algum som. Começa e termina com o menu aberto."""
    fechar_menu(q)
    abrir_menu(q)
    if saida_de_som(q):
        esperar_saida(q)
    antes = sons(q)
    fechar_menu(q)
    abrir_menu(q)
    return bool(esperar(lambda: sons(q) > antes, 2))


def barra_sai_da_frente(q, site):
    """Desce a página como a pessoa e diz se a barra sumiu. Na volta, ela tem de estar inteira."""
    antes = site.avaliar("scrollY")
    q.rolar(site, "baixo")
    controle(site.esperar(f"scrollY > {antes + 100}", 6), f"a página não desceu: ficou em {site.avaliar('scrollY')}")
    sumiu = q.barra_some()
    # Ela também não pode sumir depois, com a página já parada.
    site.parou()
    sumiu = sumiu or q.barra_some(1)
    q.rolar(site, "cima")
    exigir(q.barra_volta(), f"a pessoa subiu a página, e a barra não voltou: à vista, {q.barra()}")
    site.parou()
    return sumiu


@prova(U, W, "Cada função desliga e liga sem fechar o app")
def funcoes(q):
    no_comeco = funcoes_agora(q)
    exigir(set(no_comeco) == set(FUNCOES), f"as funções mudaram, e esta prova não: {sorted(set(no_comeco) ^ set(FUNCOES))}")
    com_chave = [f for f in FUNCOES if f not in q.SEM_CHAVE]
    pid = q.processo()
    # Conta as vibrações sem precisar de motor no emulador.
    q.tela.avaliar("""(() => { const v = navigator.vibrate?.bind(navigator) ?? (() => {});
      window.__vibrou = 0; navigator.vibrate = (x) => { window.__vibrou++; return v(x); } })()""")
    contar_sons(q)
    frente = q.abrir(A + "/longa.html")
    fundo = q.abrir(B + "/nada.html", fundo=True).aba

    def conferir(id, ligada):
        esperar(lambda: funcoes_agora(q)[id] is ligada, 4)
        agora = funcoes_agora(q)[id]
        marca, comando = MARCAS[id]
        vibrou = q.tela.avaliar("window.__vibrou")
        abrir_menu(q)
        na_tela = q.ha(*marca) if marca else ligada
        if id == "vibracao":
            na_tela = q.tela.avaliar("window.__vibrou") > vibrou
        elif id == "efeitos_sonoros":
            na_tela = faz_som(q)
            exigir(ligada or not saida_de_som(q), "desligada, a saída de áudio continua aberta")
        elif id == "barra_some":
            fechar_menu(q)
            na_tela = barra_sai_da_frente(q, frente)
            abrir_menu(q)
        dados = {**comando[1], **({"aba": fundo} if id == "suspender_abas" else {})} if comando else None
        recusa = q.recusa(comando[0], **dados) if comando else None
        certo = agora is ligada and na_tela is ligada and recusa == (None if ligada or not comando else "funcao_desligada")
        exigir(certo, f"{id} {'ligada' if ligada else 'desligada'}: guardada {agora}, na tela {na_tela}, recusa {recusa}")

    def mudar(id):
        """O menu já está aberto."""
        q.tocar("menuitem", "funcoes.titulo")
        q.tocar("switch", f"f.{id}.nome")
        q.recuar()
        exigir(esperar(lambda: not q.ha("heading", "funcoes.titulo"), 6), "a tela Funções não fechou")

    if q.SEM_CHAVE:
        sem_chave(q, frente)
    q.tocar("button", "barra.menu")
    for id in com_chave:
        # A volta ao estado de antes é a segunda: nenhuma prova daqui para a frente herda uma troca.
        for ligada in (not no_comeco[id], no_comeco[id]):
            mudar(id)
            conferir(id, ligada)
    q.recuar()
    # Desligar as abas, no fim da lista, leva junto as duas que precisam delas, e religar não as traz de volta.
    certo = {id: ligada and id not in ("anonima", "suspender_abas") for id, ligada in no_comeco.items()}
    exigir(funcoes_agora(q) == certo, f"mexer em uma função mudou outra: {funcoes_agora(q)}")
    exigir(q.processo() == pid, "o app fechou no meio")
    exigir(not q.tela.avaliar("window.__provas.some((a) => a.tipo === 'caiu')"), "uma página caiu")
    return f"{len(com_chave)} funções, pelo mesmo processo" + ("; sem saída de áudio aqui, contei as ordens de tocar" if q.tela.avaliar("window.__semSaida === true") else "")


def sem_chave(q, site):
    """O que só o celular tem aparece explicado e sem chave, e a barra não some mesmo com a função ligada."""
    q.menu("funcoes.titulo")
    exigir(q.achar("switch", "f.favoritos.nome"), "a tela Funções não abriu")
    linhas = q.tela.avaliar("document.body.innerText")
    for id in q.SEM_CHAVE:
        exigir(not q.ha("switch", f"f.{id}.nome"), f"há chave para {id}, que aqui não faz nada")
        explicada = f"{q.texto(f'f.{id}.nome')}\n{q.texto(f'f.{id}.nota')} {q.texto('funcoes.so_celular')}"
        exigir(explicada in linhas, f"a tela não explica que {id} só existe no celular")
    q.recuar()
    exigir(esperar(lambda: not q.ha("heading", "funcoes.titulo"), 6), "a tela Funções não fechou")
    if "barra_some" in q.SEM_CHAVE:
        controle(funcoes_agora(q)["barra_some"], "a função está desligada, então a barra ficar não provaria nada")
        exigir(not barra_sai_da_frente(q, site), "a barra some ao rolar, e aqui um site conseguiria prendê-la escondida")


@prova(U, W, "Voltar ao padrão religa tudo")
def padrao(q):
    """Tudo o que a pessoa mudou volta: o que ela desligou liga, e o som, que ela ligou, desliga."""
    q.cmd("funcao_ligar", id="abas", ligada=False)
    q.cmd("funcao_ligar", id="efeitos_sonoros", ligada=True)
    q.reabrir()
    mudadas = funcoes_agora(q)
    controle(not mudadas["abas"] and mudadas["efeitos_sonoros"], f"as escolhas de antes não ficaram guardadas: {mudadas}")
    q.menu("funcoes.titulo")
    q.tocar("button", "funcoes.padrao")
    exigir(q.achar("heading", "funcoes.padrao_titulo"), "não pediu confirmação")
    # Há dois botões com este nome; só o da pergunta está ao alcance.
    q.tocar("button", "funcoes.padrao")
    certo = {id: id not in NASCEM_DESLIGADAS for id in FUNCOES}
    esperar(lambda: funcoes_agora(q) == certo, 6)
    diferentes = {id: "ligada" if ligada else "desligada" for id, ligada in funcoes_agora(q).items() if ligada is not certo.get(id)}
    exigir(not diferentes, f"depois de voltar ao padrão, ficou errado: {diferentes}")
    # E é isso que a pessoa vê nas chaves.
    exigir(q.achar("switch", "f.efeitos_sonoros.nome"), "a tela Funções não voltou")
    na_tela = {id: q.marcada("switch", f"f.{id}.nome") for id in FUNCOES if id not in q.SEM_CHAVE}
    exigir(all(na_tela[id] is certo[id] for id in na_tela), f"as chaves mostram outra coisa: {na_tela}")
    q.recuar()
    return "com confirmação; tudo ligado, menos o som, que tinha sido ligado e desliga"


@prova(U, W, "Download com a função desligada não baixa")
def download_desligado(q):
    q.cmd("funcao_ligar", id="downloads", ligada=False)
    q.reabrir()
    try:
        antes = q.em_downloads()
        site = q.abrir(A + "/nada.html")
        fim = baixar(q, site, "/lento?nome=desligado.bin")
        exigir(fim and fim["estado"] == "cancelada", f"o download seguiu: {fim}")
        # O aviso de cancelada pode sair um instante antes de o arquivo ser apagado.
        exigir(esperar(lambda: q.em_downloads() == antes, 6), f"sobrou arquivo: {sorted(set(q.em_downloads()) - set(antes))}")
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


@prova(U, W, "Trocar de idioma na hora")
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
        q.fotografar(f"idioma-{idioma}")
    exigir(q.tela.avaliar("window.__mesma === true"), "a interface recarregou")
    controle(len(set(titulos.values())) > 3, f"os títulos não mudaram: {titulos}")
    q.recuar()
    return ", ".join(titulos.values())


def sobra(q):
    """Controles que passam da largura da tela."""
    return q.tela.avaliar("""[...document.querySelectorAll('button, a, input, label, h1, h2, p')]
      .filter((e) => !e.closest('[inert], .sr-only') && !e.matches('.sr-only') && e.checkVisibility())
      .map((e) => [e, e.getBoundingClientRect()])
      .filter(([, r]) => r.width && (r.left < -1 || r.right > innerWidth + 1))
      .map(([e]) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40)).slice(0, 5)""")


@prova(U, W, "Cancelar um download")
def cancelar(q):
    site = q.abrir(A + "/nada.html")
    antes, desde = q.em_downloads(), q.marca()
    site.avaliar("setTimeout(() => { location.href = '/lento?nome=cancelado.bin' }, 0)")
    b = q.aviso("baixa", desde, 15, lambda b: b["recebido"] > 500_000)
    exigir(b, "o download não andou")
    controle(any("cancelado" in n for n in q.em_downloads()), "o arquivo pela metade nem apareceu, então sumir não provaria nada")
    q.pagina("baixa_cancelar", id=b["id"])
    fim = acabou(q, desde, 10)
    exigir(fim and fim["estado"] == "cancelada", f"não cancelou: {fim}")
    exigir(esperar(lambda: q.em_downloads() == antes, 6), f"sobrou: {sorted(set(q.em_downloads()) - set(antes))}")
    return f"cancelado com {b['recebido'] // 1024} KB, sem sobra"


@prova(U, W, "Nome repetido não apaga o anterior")
def repetido(q):
    site = q.abrir(A + "/nada.html")
    nome = f"igual-{secrets.token_hex(3)}.bin"
    nomes = []
    for _ in range(2):
        fim = baixar(q, site, "/pequeno?nome=" + nome)
        exigir(fim and fim["estado"] == "pronta", f"não terminou: {fim}")
        nomes.append(fim["nome"])
    exigir(len(set(nomes)) == 2, f"o segundo aviso trouxe o nome do primeiro: {nomes}")
    exigir(all(q.soma(n) == resumo(PEQUENO) for n in nomes), f"faltou um dos dois: {nomes}")
    return " e ".join(nomes)


@prova(U, W, "Nome de download com acento chega inteiro")
def acento(q):
    site = q.abrir(A + "/nada.html")
    vieram, detalhe = {}, "em utf-8, latin-1 e filename*"
    for como, no_endereco in [("utf-8", False), ("filename*", False), ("latin-1", True), ("latin-1", False)]:
        chave = secrets.token_hex(3)
        nome = certo = f"férias não são ilusão {chave}.bin"
        q.servidor_de_provas.nomes[chave] = nome
        if como == "latin-1" and not no_endereco and q.PERDE_LATIN1:
            certo = re.sub(r"[^ -~]", "_", nome)
            detalhe += f"; em latin-1, sem o nome no endereço, o motor perde os acentos: {certo}"
        # O nome no endereço é o que muitos servidores fazem: `/arquivos/férias.bin`.
        fim = baixar(q, site, f"/acento?como={quote(como)}&chave={chave}" + (f"&nome={quote(nome)}" if no_endereco else ""))
        exigir(fim and fim["estado"] == "pronta", f"{como}: {fim}")
        if fim["nome"] != certo or certo not in q.em_downloads():
            vieram[como + (" com o nome no endereço" if no_endereco else "")] = fim["nome"]
    exigir(not vieram, f"o nome mudou: {vieram}")
    return detalhe


@prova(U, W, "Download feito na página, blob e data")
def blob(q):
    site = q.abrir(A + "/arquivos.html")
    vistos = []
    for js, nome in [("baixarBlob(3 * 1024 * 1024, 'do-blob.bin')", "blob"), ("baixarData(60000, 'do-data.bin')", "data")]:
        desde = q.marca()
        certa = site.avaliar(js, 30)
        fim = acabou(q, desde)
        if not fim:
            # Sem toque, o motor pode ter segurado o segundo arquivo da página. Ou é este tipo que não baixa.
            site.tocar("body")
            desde = q.marca()
            site.avaliar(js, 30)
            depois = acabou(q, desde, 15)
            raise Reprovou(f"{nome}: nenhum download começou; com um toque antes, {'veio ' + depois['estado'] if depois else 'também não'}")
        exigir(fim["estado"] == "pronta", f"{nome}: {fim}")
        exigir(q.soma(fim["nome"]) == certa, f"{nome}: o arquivo veio diferente")
        vistos.append(f"{nome} {fim['recebido']} bytes")
    return "; ".join(vistos)


@prova(U, W, "Download que exige estar logado")
def logado(q):
    nome = f"privado-{secrets.token_hex(3)}.bin"
    site = q.abrir(A + "/nada.html")
    site.avaliar("document.cookie = 'sessao=; max-age=0; path=/'")
    q.pagina("limpar_dados")
    controle(site.avaliar("fetch('/privado').then((r) => r.text())").startswith("<title>Login"), "o arquivo sai mesmo sem login")
    site.avaliar("fetch('/entrar').then((r) => r.text())")
    fim = baixar(q, site, "/privado?nome=" + nome)
    exigir(fim and fim["estado"] == "pronta" and q.soma(fim["nome"]) == resumo(PRIVADO), f"veio outra coisa: {fim}")
    return "o arquivo certo, e não a página de login"


@prova(U, W, "Avisos da página")
def avisos(q):
    site = q.abrir(A + "/nada.html")
    foco_sozinho, feitas = [], []

    def apareceu(js):
        # O toque também renova o limite de avisos por minuto.
        site.tocar()
        desde = q.marca()
        site.avaliar(f"void (delete window.r, setTimeout(() => {{ window.r = {{ v: {js} }} }}, 0))")
        return q.aviso("pedido", desde, 8)

    def sumiu(js):
        """Um alert com outro toque separa os dois motivos: este tipo de pergunta, ou o limite, que não viu os toques."""
        if not site.vale("!!window.r"):
            return f"{js}: nenhuma pergunta apareceu, e a página ficou parada"
        veio, outro = json.dumps(site.avaliar("window.r.v ?? null")), apareceu("alert('e este?')")
        return (f"{js}: nenhuma pergunta apareceu, e a página recebeu {veio}; antes dela, {len(feitas)} apareceram, cada uma "
                f"depois de um toque na página; em seguida, com outro toque, um alert {'aparece' if outro else 'também não aparece'}")

    def perguntar(js, especie, sim, digitar=None):
        p = apareceu(js)
        if not p:
            raise Reprovou(sumiu(js))
        feitas.append(js)
        exigir(p["especie"] == especie and p["origem"] == A, f"{js}: {p}")
        if digitar:
            exigir(q.achar("textbox", "pedido.resposta"), "a pergunta não tem onde responder")
            foco_sozinho.append(esperar(lambda: q.tela.avaliar("document.hasFocus()"), 1))
            q.tocar("textbox", "pedido.resposta")
            # A página estava com o teclado. Digitar antes de ele mudar de dono escreveria nela.
            pronto = "document.hasFocus() && document.activeElement?.tagName === 'INPUT'"
            exigir(esperar(lambda: q.tela.avaliar(pronto), 6), "tocar no campo da resposta não pôs o cursor nele")
            q.digitar(digitar)
            exigir(esperar(lambda: q.tela.avaliar("document.activeElement?.value") == digitar, 6), "o que foi digitado não apareceu no campo")
        q.responder(p, sim)
        exigir(site.esperar("!!window.r", 8), f"{js}: a página não recebeu a resposta")
        return site.avaliar("window.r.v ?? null")

    exigir(perguntar("alert('oi') ?? 'seguiu'", "aviso", True) == "seguiu", "a página não seguiu depois do aviso")
    exigir(perguntar("confirm('pode?')", "confirma", True) is True, "o sim não chegou")
    # Uma pergunta logo depois da outra, com a resposta na hora: no computador, ela já apareceu por baixo do site,
    # que ainda não tinha saído da frente, e o toque caía nele.
    for vez in range(1, 6):
        exigir(perguntar("confirm('pode?')", "confirma", False) is False, f"o não não chegou, na vez {vez}")
    dito = perguntar("prompt('nome?', '')", "pergunta", True, "qoto")
    exigir(dito == "qoto", f"a resposta digitada chegou como {dito}")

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
    sem_tocar = "já pode digitar" if all(foco_sozinho) else "precisa tocar no campo para digitar"
    return f"aviso, confirma, pergunta ({sem_tocar}) e sair; de 6 avisos seguidos, 3 aparecem"


@prova(U, W, "Abrir em segundo plano")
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


@prova(U, W, "Foto da aba")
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


@prova(U, W, "Ícone do site")
def icone(q):
    desde = q.marca()
    site = q.abrir(A + "/longa.html")
    i = q.aviso("icone", desde, 12, aba=site.aba)
    exigir(i and i["dados"].startswith("data:image/png;base64,"), f"sem ícone: {str(i)[:100]}")
    largura, altura, *cor = cor_do_meio(q, i["dados"])
    exigir(max(largura, altura) <= 64 and parecida(cor, (200, 90, 20)), f"{largura}x{altura}, cor {cor}")
    return f"{largura}x{altura}"


@prova(U, W, "HTML local completo")
def html_local(q):
    s = q.servidor_de_provas
    dona = q.abrir_local(q.arquivos.site())
    exigir(dona.esperar("!!window.carregou", 10), "o módulo da página não rodou")
    achou = dona.avaliar("window.carregou")
    certo = {"modulo": "modulo", "estilo": "estilo", "fonte": 1, "dados": "SEGREDO LOCAL", "figuras": [96, 96]}
    exigir(achou == certo, f"carregou {achou}")
    exigir(dona.avaliar("decodeURIComponent(location.pathname)") == "/página #1.html", "o nome com acento e # se perdeu")
    recente = q.cmd("recentes_listar")[0]
    exigir(recente["nome"] == "site de prova.zip", f"nome nos recentes: {recente['nome']}")
    q.fotografar("html-local")
    inicio = len(s.pedidos)
    dona.tocar()
    p = s.chegou(lambda p: p["dados"].get("veio") == "do-arquivo", 10, inicio)
    exigir(p, "o link para a internet não abriu")
    exigir("local.qoto" not in json.dumps(p["cabecalhos"]), f"o site soube do endereço do arquivo: {p['cabecalhos']}")
    exigir(esperar(lambda: q.abas()[0] not in (0, dona.aba), 6), "o site abriu dentro da aba do arquivo")
    exigir(dona.avaliar("document.title") == "Site da pessoa", "a aba do arquivo mudou")
    q.pagina("fechar", aba=dona.aba)
    aba = q.cmd("recente_abrir", id=recente["id"])["aba"]
    exigir(aba in q.abas()[1], "não reabriu pelos recentes")
    salva = q.site(aba, lambda u: "local.qoto" in u)
    exigir(salva.esperar("!!window.carregou", 10), "reaberta pelos recentes, a página não carregou")
    salva.avaliar("setTimeout(() => { location.href = 'salva da internet.html' }, 0)")
    exigir(salva.esperar("document.title === 'Página salva' && document.images[0]?.complete", 10), "a segunda página do arquivo não abriu")
    exigir(salva.avaliar("document.images[0].naturalWidth") == 96, "página que esconde de onde veio perdeu a imagem dela")
    return "imagem, fonte, módulo, fetch, nomes difíceis e página salva da internet; link abre em aba comum"
