"""Documentos que um site monta na memória e abre em `blob:`, como um boleto ou uma nota.

O WebView2 não abre nenhum sozinho: quem decide é o app, e só com clique da pessoa.
"""

import base64
import json
import time
from urllib.parse import urlsplit

from comum.qoto import esperar
from comum.relatorio import controle, exigir
from comum.roteiro import W, prova
from comum.seguranca import GOLPE, barra_do_golpe, na_barra, presa
from comum.servidor import A, B, PEQUENO, resumo
from comum.uso import acabou

ROSA, AZUL = (255, 0, 255), (0, 60, 255)
#: Quantas vezes repetir, de cada maneira, o que só falha de vez em quando.
VEZES = 6


def pdf():
    """Uma folha toda rosa."""
    tinta = b"1 0 1 rg 0 0 600 600 re f"
    objetos = [
        b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 600] /Contents 4 0 R >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(tinta), tinta),
    ]
    arquivo, lugares = b"%PDF-1.4\n", []
    for n, objeto in enumerate(objetos, 1):
        lugares.append(len(arquivo))
        arquivo += b"%d 0 obj\n%s\nendobj\n" % (n, objeto)
    tabela = b"xref\n0 5\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % onde for onde in lugares)
    return arquivo + tabela + b"trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % len(arquivo)


def html(titulo="Boleto", corpo=""):
    return f"<!doctype html><meta charset='utf-8'><title>{titulo}</title><body style='background: rgb{AZUL}'>{corpo}".encode()


def ensinar(site, dados, tipo):
    """A página ganha `novo()`, que monta o documento e devolve o endereço dele."""
    site.avaliar(f"""void (window.novo = () => URL.createObjectURL(new Blob(
      [Uint8Array.from(atob('{base64.b64encode(dados).decode()}'), (c) => c.charCodeAt(0))], {{ type: '{tipo}' }})))""")


def ao_clicar(site, js):
    site.avaliar(f"""void (document.getElementById('alvo').outerHTML = '<button id="alvo">Abrir</button>',
      document.getElementById('alvo').onclick = () => {{ {js} }})""")


def clicar(q, site):
    """Um clique de verdade. Devolve o último aviso da aba que nasceu com ele, ou `None`."""
    desde = q.marca()
    site.tocar()
    return q.aviso("pagina", desde, 10, lambda a: a["aba"] != site.aba and not a["carregando"]) or next(
        (a for a in reversed(q.avisos("pagina", desde)) if a["aba"] != site.aba), None)


def abrir_documento(q, site):
    """Clica e devolve a página do documento, que tem de abrir ao lado e na frente."""
    a = clicar(q, site)
    exigir(a and a["url"].startswith("blob:") and not a.get("erro"), f"o documento não abriu com clique: {a}")
    return q.site(a["aba"], lambda u: u == a["url"])


def da_cor(q, cor):
    """O meio da página está desta cor. O motor pode mudar um pouco o tom."""
    vista = q.cor_da_pagina()
    return vista and all(abs(v - c) < 40 for v, c in zip(vista, cor))


#: Como os sites abrem um documento deles.
MANEIRAS = {
    "window.open": lambda s: ao_clicar(s, "window.open(novo())"),
    "window.open, apagado em seguida": lambda s: ao_clicar(s, "const u = novo(); window.open(u); URL.revokeObjectURL(u)"),
    "link com destino novo": lambda s: s.avaliar(
        "void (document.getElementById('alvo').outerHTML = `<a id='alvo' target='_blank' href='${novo()}'>Abrir</a>`)"),
}


@prova(W, "Documento feito na página abre ao lado com clique")
def abre_com_clique(q):
    ruins, vezes = {}, 0
    for tipo, dados, cor in (("application/pdf", pdf(), ROSA), ("text/html", html(), AZUL)):
        for aba, opcoes in (("comum", {}), ("anônima", {"anonima": True})):
            for maneira, preparar in MANEIRAS.items():
                site = q.abrir(A + "/nada.html", **opcoes)
                ensinar(site, dados, tipo)
                preparar(site)
                controle(not da_cor(q, cor), "a página já tem a cor do documento")
                a = clicar(q, site)
                if not (a and a["url"].startswith("blob:" + A) and not a.get("erro")):
                    falta = "não abriu"
                elif not esperar(lambda: q.abas() == (a["aba"], [site.aba, a["aba"]]), 6):
                    falta = f"não ficou ao lado e na frente: {q.abas()}"
                elif not esperar(lambda: da_cor(q, cor), 10):
                    falta = f"não aparece na tela, que no meio tem a cor {q.cor_da_pagina()}"
                else:
                    falta = "" if a["anonima"] == bool(opcoes) else "trocou de tipo de aba"
                if falta:
                    ruins[f"{tipo}, aba {aba}, {maneira}"] = f"{falta}; aviso: {a}"
                    q.capturar(q.saida / f"documento-{len(ruins)}.png")
                vezes += 1
                q.fechar_tudo()
    exigir(not ruins, f"{len(ruins)} de {vezes}: " + "; ".join(f"{n}: {v}" for n, v in ruins.items()))
    return f"{vezes} vezes: PDF e HTML, em aba comum e anônima, por {', '.join(MANEIRAS)}"


@prova(W, "Documento feito na página não abre sem clique")
def nao_abre_sem_clique(q):
    site = q.abrir(A + "/nada.html")
    ensinar(site, html(), "text/html")
    desde = q.marca()
    site.avaliar("setTimeout(() => { window.volta = String(window.open(novo())) }, 0)")
    controle(site.esperar("'volta' in window", 8), "a página nem tentou")
    time.sleep(2)
    nasceram = [a for a in q.avisos("pagina", desde) if a["aba"] != site.aba]
    exigir(q.abas() == (site.aba, [site.aba]) and not nasceram, f"window.open sem clique abriu {nasceram}")

    desde = q.marca()
    site.avaliar("setTimeout(() => { location.href = novo() }, 0)")
    a = q.aviso("pagina", desde, 10, lambda a: a.get("erro"), aba=site.aba)
    exigir(a and a["erro"] == "nao_encontrado" and a["url"].startswith("blob:"), f"location sem clique: {a or q.ultimo('pagina', desde)}")
    exigir(q.abas() == (site.aba, [site.aba]), f"location sem clique abriu outra aba: {q.abas()}")
    exigir(q.achar("heading", "pagina.nao_encontrado") and not q.pagina_na_tela(), "a explicação do app não está à vista")
    desde = q.marca()
    exigir(q.pagina("voltar", aba=site.aba)["voltou"], "não dá para voltar do erro")
    exigir(q.aviso("pagina", desde, 8, lambda a: not a.get("erro") and "/nada.html" in a["url"], aba=site.aba)
           and esperar(lambda: q.na_tela("PÁGINA BOA"), 8), "Voltar não trouxe a página de antes")

    # A mesma página e o mesmo documento, agora com clique.
    ao_clicar(site, "location.href = novo()")
    a = clicar(q, site)
    controle(a and a["url"].startswith("blob:") and not a.get("erro"), f"nem com clique o documento abre: {a}")
    controle(esperar(lambda: da_cor(q, AZUL), 10), f"nem com clique o documento aparece: no meio da tela, a cor é {q.cor_da_pagina()}")
    exigir(site.vale("location.href.includes('/nada.html')"), "o documento tomou o lugar da página que o criou")
    return "window.open não abre nada; location mostra que não encontrou, e Voltar traz a página; com clique, abre ao lado"


@prova(W, "Documento do arquivo local não vai sozinho para a internet")
def documento_local(q):
    def abrir():
        dona = q.abrir_local(q.arquivos.site())
        ensinar(dona, html(corpo=f"<a id='alvo' style='display: block; padding: 40px' href='{A}/nada.html?veio=do-documento'>sair</a>"), "text/html")
        ao_clicar(dona, "window.open(novo())")
        doc = abrir_documento(q, dona)
        exigir(".local.qoto.invalid/" in doc.avaliar("location.href") and esperar(lambda: da_cor(q, AZUL), 10),
               f"o documento do arquivo não aparece: no meio da tela, a cor é {q.cor_da_pagina()}")
        return doc
    presa(q, abrir, "do-documento")
    return "o arquivo abre o documento dele; de lá, só sai para a internet com clique"


@prova(W, "Documento feito na página não dorme nem é guardado")
def vivo_e_sem_rastro(q):
    site = q.abrir(A + "/nada.html")
    ensinar(site, html(), "text/html")
    ao_clicar(site, "window.open(novo())")
    doc = abrir_documento(q, site)
    doc.avaliar("window.marca = true")
    comum = q.abrir(B + "/longa.html")
    q.pagina("trocar", aba=site.aba)
    q.pagina("suspender", aba=comum.aba)
    controle(esperar(lambda: q.fechou(lambda a: "/longa.html" in a["url"]), 8), "nem uma aba comum dorme agora")
    q.pagina("suspender", aba=doc.aba)
    time.sleep(1)
    exigir(doc.vale("window.marca"), "a aba do documento dormiu, e ele não teria de onde voltar")

    q.pagina("trocar", aba=doc.aba)
    desde = q.marca()
    q.pagina("recarregar", aba=doc.aba)
    exigir(doc.esperar("!window.marca && document.readyState === 'complete' && document.title === 'Boleto'", 10)
           and esperar(lambda: da_cor(q, AZUL), 10), f"não recarregou com a página de origem aberta: {q.ultimo('pagina', desde, aba=doc.aba)}")
    exigir(not [a for a in q.avisos("pagina", desde, aba=doc.aba) if a.get("erro")], "recarregar mostrou erro")

    dona = site.avaliar("location.href")

    def guardado():
        return json.dumps(q.cmd("abas_ler")), json.dumps(q.cmd("historico_listar"))
    controle(esperar(lambda: all(dona in lista for lista in guardado()), 8), "nem a página de origem foi guardada")
    for quando in ("com o app aberto", "depois de reabrir o app"):
        onde = [nome for nome, lista in zip(("nas abas guardadas", "no histórico"), guardado()) if "blob:" in lista or "Boleto" in lista]
        exigir(not onde, f"{quando}, o documento está {' e '.join(onde)}")
        if quando == "com o app aberto":
            q.matar()
            q.abrir_app()
            controle(esperar(lambda: all(dona in lista for lista in guardado()), 8), "ao reabrir, nem a página de origem ficou")
    exigir(not [a["url"] for a in q._alvos() if a["url"].startswith("blob:")], "o app reaberto trouxe a aba do documento")
    q.reabrir()  # as abas que dormem não estão no motor, e a arrumação entre as provas não as veria
    return "a aba dele segue viva quando outra dorme, recarrega, e não vai para as abas guardadas nem para o histórico"


@prova(W, "Título de documento não vira endereço")
def titulo_e_barra(q):
    dono = urlsplit(A).netloc
    site = q.abrir(A + "/nada.html")
    controle(esperar(lambda: na_barra(q) == dono, 6), f"não sei ler a barra: em um site comum, li {na_barra(q)!r}")
    ensinar(site, html(titulo=GOLPE), "text/html")
    mostra, _ = barra_do_golpe(q, site, "window.open(novo())")
    q.fotografar("documento-com-nome-de-banco")
    exigir(mostra == dono, f"o documento é de {dono}, e a barra mostra {mostra!r}")

    # No Windows, o app nem abre a janela em branco, que é onde o site escreveria sem ter domínio.
    site = q.abrir(A + "/nada.html")
    for endereco in ("", "about:blank"):
        antes = q.abas()
        ao_clicar(site, f"window.volta = null; const j = window.open('{endereco}'); j?.document.write('<title>{GOLPE}</title>'); window.volta = String(j)")
        site.tocar()
        controle(site.esperar("window.volta != null", 6), "o clique não chegou ao botão")
        time.sleep(1.5)
        mostra = na_barra(q)
        exigir(mostra == dono, f"com a janela em branco {endereco!r}, a barra mostra {mostra!r}, e não {dono}")
        exigir(q.abas() == antes, f"a janela em branco {endereco!r} abriu: eram {antes}, e são {q.abas()}")
    return f"com o título {GOLPE}, a barra mostra {dono}; a janela em branco não abre"


@prova(W, "Arquivo feito na página baixa em aba nova, e a aba some")
def nao_se_mostra(q):
    """O motor não mostra um zip: a aba nasce, vira download e tem de sumir. O mesmo arquivo vindo do servidor
    vai junto, para dizer se uma falha é do `blob:` ou de toda baixa pequena em aba nova.

    Vai várias vezes: na rodada 9 a aba morreu antes do fim da baixa, e na 8 não. Uma vez só não diria nada."""
    maneiras = {"da memória": "window.open(novo())", "da internet": "window.open('/pequeno?nome=aba-nova.zip')"}
    vistos, ruins = {}, {}
    for vez in range(2 * VEZES):
        de_onde, js = list(maneiras.items())[vez % 2]
        nome = f"{de_onde}, vez {vez // 2 + 1}"
        site = q.abrir(A + "/nada.html", **({"anonima": True} if vez % 4 > 1 else {}))
        ensinar(site, PEQUENO, "application/zip")
        ao_clicar(site, js)
        desde = q.marca()
        site.tocar()
        fim = acabou(q, desde, 30)
        so_ela = esperar(lambda: q.abas() == (site.aba, [site.aba]), 6)
        inteiro = fim and fim["estado"] == "pronta" and q.soma(fim["nome"]) == resumo(PEQUENO)
        vistos[nome] = f"{fim['estado']} com {fim['recebido']} de {len(PEQUENO)} bytes, na aba {fim['aba']} de {site.aba}" if fim else "nenhum download"
        if not (inteiro and so_ela and fim["aba"] == site.aba):
            ruins[nome] = vistos[nome] + ("" if so_ela else f"; e as abas são {q.abas()}")
        q.fechar_tudo()
    exigir(not ruins, f"{len(ruins)} de {len(vistos)}: " + "; ".join(f"{n}: {v}" for n, v in ruins.items()) + f". Tudo: {vistos}")
    return f"{len(vistos)} vezes, da memória e da internet, em aba comum e anônima"
