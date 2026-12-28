"""O que a pessoa escolhe em Aparência e em Sons, igual no Android e no Windows."""

import json

from .qoto import PADRAO, a_vista, esperar
from .relatorio import controle, exigir
from .roteiro import APARENCIA, BARRA, W, contar_sons, esperar_saida, prova, saida_de_som, sons
from .servidor import A, PAGINAS
from .uso import abrir_menu, fechar_menu, sobra

ESCURO = "matchMedia('(prefers-color-scheme: dark)').matches"
#: Marca a página para saber se ela é a mesma, e conta as trocas de tema que ela viu.
VIGIAR = """(() => {
  window.trocas = 0;
  window.tema = matchMedia('(prefers-color-scheme: dark)');
  tema.addEventListener('change', () => trocas++);
  return window.viva = Math.random();
})()"""


def escolher(q, *opcoes, janela=None):
    """Vai a Ajustes, marca cada opção com um toque e volta para onde estava. Umas ficam em uma janela dali."""
    q.menu("ajustes.titulo")
    exigir(q.achar("heading", "ajustes.titulo"), "a tela Ajustes não abriu")
    if janela:
        q.tocar("button", janela)
    for chave in opcoes:
        q.tocar("radio", chave)
        exigir(esperar(lambda: q.marcada("radio", chave), 5), f"o toque em “{q.texto(chave)}” não marcou")
    if janela:
        q.tocar("button", "geral.fechar")
    q.recuar()
    exigir(esperar(lambda: not q.ha("heading", "ajustes.titulo"), 6), "a tela Ajustes não fechou")


def abrir_as_duas(q, caminho="/nada.html"):
    """Uma aba comum e uma anônima, com a marca de cada página."""
    abas = {"comum": q.abrir(A + caminho), "anônima": q.abrir(A + caminho, anonima=True)}
    return abas, {nome: site.avaliar(VIGIAR) for nome, site in abas.items()}


def seguem_vivas(abas, marcas, quando):
    for nome, site in abas.items():
        exigir(site.vale("window.viva") == marcas[nome], f"{quando}: a página da aba {nome} carregou de novo")


# ---------------------------------------------------------------------------- tema

def por_a_noite(q, *minutos):
    """Escreve as duas horas nos campos de Ajustes, que precisa estar aberta. O teclado de horas é do sistema."""
    q.tela.avaliar(f"""(async () => {{
      const horas = {json.dumps([f"{m // 60 % 24:02}:{m % 60:02}" for m in minutos])};
      const escrever = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      for (const [n, hora] of horas.entries()) {{
        const campo = document.querySelectorAll('input[type=time]')[n];
        escrever.call(campo, hora);
        campo.dispatchEvent(new Event('input', {{ bubbles: true }}));
        await new Promise((ok) => setTimeout(ok, 100));
      }}
    }})()""")
    quer = [m % 1440 for m in minutos]
    guardada = [None]

    def ficou():
        noite = q.cmd("config_ler")["noite"]
        guardada[0] = [noite["de"], noite["ate"]]
        return guardada[0] == quer
    exigir(esperar(ficou, 5), f"pus a noite em {quer}, e ficou guardada {guardada[0]}")


@prova(APARENCIA, W, "O site vê o tema do app, sem recarregar")
def tema_no_site(q):
    """O aparelho está sempre no contrário do que a pessoa escolhe: quem copiasse o aparelho reprovaria."""
    q.tema_do_aparelho(False)
    abas, marcas = abrir_as_duas(q)
    q.tela.avaliar("window.__mesma = true")
    escuras, visto = {nome: False for nome in abas}, {nome: 0 for nome in abas}
    controle(all(site.avaliar(ESCURO) is False for site in abas.values()), "com o aparelho no claro e nada escolhido, o site já começa no escuro")

    def conferir(passo, escuro):
        # Quem está na frente é uma de cada vez: a que está atrás na hora da troca também tem de saber.
        for nome, site in reversed(abas.items()):
            if escuras[nome] is not escuro:
                escuras[nome], visto[nome] = escuro, visto[nome] + 1
            q.pagina("trocar", aba=site.aba)
            exigir(site.esperar(f"{ESCURO} === {json.dumps(escuro)}", 10),
                   f"{passo}: a aba {nome} devia ver o {'escuro' if escuro else 'claro'}, e vê o contrário")
            site.esperar(f"trocas === {visto[nome]}", 4)
            trocas = site.avaliar("trocas")
            exigir(trocas == visto[nome], f"{passo}: a aba {nome} devia ter visto {visto[nome]} trocas de tema desde que abriu, e viu {trocas}")
        exigir(esperar(lambda: q.tela.avaliar("document.documentElement.dataset.tema") == ("escuro" if escuro else "claro"), 5),
               f"{passo}: o app não ficou no {'escuro' if escuro else 'claro'}")
        seguem_vivas(abas, marcas, passo)
        exigir(q.tela.avaliar("window.__mesma === true"), f"{passo}: a tela do app foi refeita")

    agora = "new Date().getHours() * 60 + new Date().getMinutes()"
    try:
        escolher(q, "tema.escuro")
        conferir("Escuro, com o aparelho no claro", True)
        q.tema_do_aparelho(True)
        escolher(q, "tema.claro")
        conferir("Claro, com o aparelho no escuro", False)
        escolher(q, "tema.sistema")
        conferir("Seguir o aparelho, no escuro", True)
        q.tema_do_aparelho(False)
        conferir("Seguir o aparelho, que passou para o claro", False)

        def horario(de, ate):
            q.menu("ajustes.titulo")
            q.tocar("radio", "tema.horario")
            exigir(esperar(lambda: q.tela.avaliar("document.querySelectorAll('input[type=time]').length") == 2, 5), "as duas horas não apareceram")
            minuto = q.tela.avaliar(agora)
            por_a_noite(q, minuto + de, minuto + ate)
            q.recuar()
            exigir(esperar(lambda: not q.ha("heading", "ajustes.titulo"), 6), "a tela Ajustes não fechou")
        horario(-60, 60)
        conferir("Por horário, no meio da noite", True)
        horario(60, 120)
        conferir("Por horário, fora da noite", False)
        # A noite começa daqui a um ou dois minutos, e ninguém toca em nada até lá.
        horario(2, 60)
        escuras["comum"], visto["comum"] = True, visto["comum"] + 1
        exigir(abas["comum"].esperar(ESCURO, 150), "a hora de escurecer chegou, e o site continua no claro")
        conferir("Por horário, com a noite começando sozinha", True)

        # Fechar e abrir: a escolha vale contra o aparelho desde o começo.
        for tema, escuro in (("escuro", True), ("claro", False)):
            q.tema_do_aparelho(not escuro)
            escolher(q, "tema." + tema)
            q.reabrir()
            exigir(q.tela.avaliar("document.documentElement.dataset.tema") == tema, f"o app não abriu no {tema} escolhido")
            for nome, opcoes in (("comum", {}), ("anônima", {"anonima": True})):
                exigir(q.abrir(A + "/nada.html", **opcoes).avaliar(ESCURO) is escuro, f"depois de reabrir no {tema}, a aba {nome} vê o contrário")
    finally:
        q.tema_do_aparelho()
        q.mudar_config(tema="sistema", noite=PADRAO["noite"])
    return f"nos quatro modos, em aba comum e anônima, com {visto['comum']} trocas vistas e nenhuma página recarregada; reabre no escolhido"


# -------------------------------------------------------------------------- estilos

ESTILOS = ("vidro", "console", "pontos", "estudio")
IDIOMAS = ("pt-BR", "en", "es", "fr", "de", "ru")
#: O que muda de um estilo para o outro no menu e na barra.
JEITO = """((menus) => {
  const menu = getComputedStyle(document.querySelector(menus)), raiz = getComputedStyle(document.documentElement);
  return [menu.fontFamily.split(',')[0], menu.borderRadius, menu.backgroundColor, raiz.getPropertyValue('--color-destaque').trim()].join(' ');
})(""" + json.dumps(a_vista("[role=menu]")) + ")"


@prova(APARENCIA, W, "Quatro estilos no claro, no escuro e na anônima")
def estilos(q):
    abas, marcas = abrir_as_duas(q)
    q.tela.avaliar("window.__mesma = true")
    vistos, fora = {}, {}
    try:
        for estilo in ESTILOS:
            for tema in ("claro", "escuro"):
                escolher(q, "estilo." + estilo, "tema." + tema)
                exigir(esperar(lambda: q.tela.avaliar("[document.documentElement.dataset.estilo, document.documentElement.dataset.tema].join()") == f"{estilo},{tema}", 5),
                       f"o app não passou para o estilo {estilo} no {tema}")
                for nome, site in abas.items():
                    q.pagina("trocar", aba=site.aba)
                    exigir(esperar(lambda: q.tela.avaliar(f"!!document.querySelector('[data-anonima] {a_vista('[data-barra]')}')") is (nome == "anônima"), 5),
                           f"{estilo}: a barra não mostra que a aba é {nome}")
                    onde = f"{estilo}-{tema}-{nome}"
                    abrir_menu(q)
                    q.fotografar(f"estilo-{onde}")
                    vistos[onde] = q.tela.avaliar(JEITO)
                    if ruim := sobra(q):
                        fora[onde] = ruim
                    fechar_menu(q)
        seguem_vivas(abas, marcas, "depois de trocar de estilo")
        exigir(q.tela.avaliar("window.__mesma === true"), "trocar de estilo refez a tela do app")
    finally:
        q.mudar_config(estilo="vidro", tema="sistema")
    exigir(not fora, f"não cabe na largura: {fora}")
    for resto in ("claro-comum", "escuro-comum", "claro-anônima", "escuro-anônima"):
        jeitos = {estilo: vistos[f"{estilo}-{resto}"] for estilo in ESTILOS}
        exigir(len(set(jeitos.values())) == len(ESTILOS), f"dois estilos saíram iguais em {resto}: {jeitos}")
    for estilo in ESTILOS:
        exigir(vistos[f"{estilo}-claro-comum"] != vistos[f"{estilo}-escuro-comum"], f"{estilo}: o claro e o escuro são iguais: {vistos[f'{estilo}-claro-comum']}")
    return f"{len(vistos)} capturas, todas diferentes, e as páginas seguem abertas"


@prova(APARENCIA, W, "Cada estilo cabe em seis idiomas")
def estilos_e_idiomas(q):
    q.abrir(A + "/nada.html")
    fora = {}
    try:
        q.dar_forma(q.ESTREITA)
        for estilo in ESTILOS:
            for idioma in IDIOMAS:
                q.mudar_config(estilo=estilo, idioma=idioma)
                exigir(q.idioma == idioma, f"a tela devia estar em {idioma}, e está em {q.idioma}")
                abrir_menu(q)
                if ruim := sobra(q):
                    fora[f"{estilo}, {idioma}, menu"] = ruim
                q.tocar("menuitem", "ajustes.titulo")
                exigir(q.achar("heading", "ajustes.titulo"), f"{estilo}, {idioma}: a tela Ajustes não abriu")
                if ruim := sobra(q):
                    fora[f"{estilo}, {idioma}, ajustes"] = ruim
                if idioma in ("de", "ru"):
                    q.fotografar(f"idioma-{estilo}-{idioma}")
                q.recuar()
                exigir(esperar(lambda: not q.ha("heading", "ajustes.titulo"), 6), "a tela Ajustes não fechou")
    finally:
        q.dar_forma(None)
        q.mudar_config(estilo="vidro", idioma="pt-BR")
    exigir(not fora, f"não cabe na largura: {fora}")
    return f"{len(ESTILOS) * len(IDIOMAS)} combinações, no menu e em Ajustes"


# -------------------------------------------------------------------------- barras

def encaixe(q, site):
    """O que há de errado no encaixe da página com as barras, ou `None`. Tudo em pontos da interface."""
    escala, (x0, y0) = q.tela.avaliar("devicePixelRatio"), q.canto_da_interface()
    x, y, largura, altura = q.lugar(site)
    pagina = [(x - x0) / escala, (y - y0) / escala, (x - x0 + largura) / escala, (y - y0 + altura) / escala]
    t = q.tela.avaliar("""((quais) => {
      const margem = (n) => parseFloat(document.documentElement.style.getPropertyValue(n)) || 0;
      const barras = [...document.querySelectorAll(quais)].map((e) => [e.dataset.barra, e.firstElementChild.getBoundingClientRect()]);
      const cima = barras.find(([lado]) => lado === 'cima'), baixo = barras.find(([lado]) => lado === 'baixo');
      return { lados: barras.map(([lado]) => lado).sort().join(' e '), certo: [margem('--m-esq'), cima ? cima[1].bottom : margem('--m-cima'),
        innerWidth - margem('--m-dir'), baixo ? baixo[1].top : innerHeight - margem('--m-fundo')] };
    })(""" + json.dumps(a_vista("[data-barra]")) + ")")
    # Um ponto e meio é o arredondamento de quem mede em pontos e em pixels.
    if all(abs(p - c) <= 1.5 for p, c in zip(pagina, t["certo"])):
        return None
    return f"a página vai de {[round(p) for p in pagina]}, e o espaço entre as barras ({t['lados']}) é {[round(c) for c in t['certo']]}"


def exigir_encaixe(q, site, onde, prazo=6):
    problema = [None]

    def certo():
        problema[0] = encaixe(q, site)
        return problema[0] is None
    exigir(esperar(certo, prazo), f"{onde}: {problema[0]}")


def em_cima(q, x, y):
    """O que a interface tem naquele ponto da tela, para a reprovação dizer quem ficou com o toque."""
    x0, y0 = q.canto_da_interface()
    return q.tela.avaliar(f"""(() => {{
      const e = document.elementFromPoint({x - x0} / devicePixelRatio, {y - y0} / devicePixelRatio);
      return e ? e.outerHTML.slice(0, 160) : 'nada';
    }})()""")


def tocar_nas_bordas(q, site, onde):
    """O dedo a poucos pontos da fronteira cai na página, e no botão do menu, só no app."""
    x, y, largura, altura = q.lugar(site)
    escala = site.avaliar("devicePixelRatio")
    for alvo, ponto in (("alto", y + 6 * escala), ("baixo", y + altura - 6 * escala)):
        site.avaliar("toques.length = 0")
        q.clicar(x + largura / 2, ponto)
        exigir(site.esperar("toques.length > 0", 4), f"{onde}: o toque na ponta “{alvo}” da página não chegou a ela; toquei em {round(x + largura / 2)}, {round(ponto)}, "
                                                     f"a página vai de {round(y)} a {round(y + altura)}, e ali a interface tem {em_cima(q, x + largura / 2, ponto)}")
        exigir(site.avaliar("toques") == [alvo], f"{onde}: o toque na ponta “{alvo}” foi parar em {site.avaliar('toques')}")
    site.avaliar("toques.length = 0")
    abrir_menu(q)
    fechar_menu(q)
    exigir(site.avaliar("toques.length") == 0, f"{onde}: o toque no botão do menu também chegou à página, em {site.avaliar('toques')}")


def com_teclado(q, site, onde):
    fundo = "parseFloat(document.documentElement.style.getPropertyValue('--m-fundo'))"
    antes = q.tela.avaliar(fundo)

    def abrir_e_fechar(de_quem, tocar, conferir):
        tocar()
        exigir(esperar(lambda: q.tela.avaliar(fundo) > antes + 100, 12), f"{onde}: tocar no campo {de_quem} não abriu o teclado")
        exigir_encaixe(q, site, f"{onde}, com o teclado aberto pelo campo {de_quem}")
        conferir()
        q.recuar()
        exigir(esperar(lambda: q.tela.avaliar(fundo) == antes, 8), f"{onde}: o teclado do campo {de_quem} não fechou")

    def campo_da_pagina():
        """Continua à vista, e o dedo ainda o acha."""
        site.avaliar("toques.length = 0")
        site.tocar("#campo")
        exigir(site.avaliar("toques")[-1] == "campo", f"{onde}: com o teclado, o toque no campo da página foi parar em {site.avaliar('toques')}")

    def campo_do_app():
        r = q.tela.avaliar("(({ top, bottom }) => [top, bottom])(document.activeElement.getBoundingClientRect())")
        livre = q.tela.avaliar(f"innerHeight - {fundo}")
        exigir(0 <= r[0] and r[1] <= livre + 1, f"{onde}: a barra de endereço ficou atrás do teclado: ela vai de {r}, e a tela livre acaba em {livre}")
    abrir_e_fechar("da página", lambda: site.tocar("#campo"), campo_da_pagina)
    abrir_e_fechar("de endereço", lambda: q.tocar("textbox", "endereco.nome"), campo_do_app)


@prova(BARRA, W, "Cada barra com cada organização não cobre a página")
def barras(q):
    site = q.abrir(A + "/bordas.html")
    viva = site.avaliar("viva")
    q.tela.avaliar("window.__mesma = true")
    vistos = []
    try:
        for organizacao in ("classica", "enxuta"):
            for barra in ("dividida", "cima", "baixo"):
                escolher(q, "aparencia." + organizacao, "aparencia." + barra, janela="ajustes.barra")
                for forma in q.FORMAS:
                    onde = f"{q.texto('aparencia.' + barra)} e {q.texto('aparencia.' + organizacao)}, {forma}"
                    q.dar_forma(forma)
                    junta = q.tela.avaliar("matchMedia('(orientation: landscape), (min-width: 900px)').matches")
                    lados = {"dividida": ["cima"] if junta else ["baixo", "cima"]}.get(barra, [barra])
                    na_tela = f"[...document.querySelectorAll('{a_vista('[data-barra]')}')].map((e) => e.dataset.barra).sort()"
                    exigir(esperar(lambda: q.tela.avaliar(na_tela) == lados, 6), f"{onde}: há barra em {q.tela.avaliar(na_tela)}, e devia haver em {lados}")
                    exigir_encaixe(q, site, onde)
                    tocar_nas_bordas(q, site, onde)
                    q.fotografar(f"barra-{barra}-{organizacao}-{forma.replace(' ', '-')}")
                    if q.TECLADO and forma == q.FORMAS[0]:
                        com_teclado(q, site, onde)
                    vistos.append(onde)
                q.dar_forma(q.FORMAS[0])
        exigir(site.vale("window.viva") == viva, "a página carregou de novo")
        exigir(q.tela.avaliar("window.__mesma === true"), "a tela do app foi refeita")
    finally:
        q.dar_forma(None)
        q.mudar_config(barra="dividida", organizacao="classica")
    return f"{len(vistos)} arranjos" + (", seis com teclado" if q.TECLADO else "") + "; nada recarregou"


# ---------------------------------------------------------------------------- MP3

#: Quanto dura o MP3 da pessoa. Todos os sons do app são mais curtos.
MEU = 1.6


def mp3_grande(arquivo):
    """O som é curto, e o arquivo passa de 1 MB pela capa do disco, na etiqueta do começo."""
    capa = 1_100_000
    tamanho = bytes(capa >> casa & 0x7F for casa in (21, 14, 7, 0))
    arquivo.write_bytes(b"ID3\x04\0\0" + tamanho + bytes(capa) + (PAGINAS / "som.mp3").read_bytes())


def mp3_adulterado(arquivo):
    """O último byte do tamanho da etiqueta tem o bit alto, fora da norma. Quem o aceita pula quase todo o som e mede um
    curto; o navegador não pula nada e abre o comprido."""
    som = (PAGINAS / "som.mp3").read_bytes()
    pular = 3 * len(som)
    controle(pular & 0x80, "com este tamanho, o bit alto mudaria a conta de quem o aceita, e o arquivo não enganaria ninguém")
    *comeco, ultimo = (pular >> casa & 0x7F for casa in (21, 14, 7, 0))
    arquivo.write_bytes(b"ID3\x04\0\0" + bytes([*comeco, 0x80 | ultimo]) + som * 4)


MP3 = {
    "bom": ("meu som.mp3", lambda a: a.write_bytes((PAGINAS / "som.mp3").read_bytes())),
    "falso": ("texto disfarçado.mp3", lambda a: a.write_text("Isto é um texto, e não um som.\n" * 200, encoding="utf-8")),
    "grande": ("com capa enorme.mp3", mp3_grande),
    "longo": ("longo demais.mp3", lambda a: a.write_bytes((PAGINAS / "som.mp3").read_bytes() * 4)),
    "adulterado": ("etiqueta trocada.mp3", mp3_adulterado),
}


@prova(APARENCIA, W, "MP3 da pessoa, e o recusado devolve o de antes")
def mp3(q):
    enderecos = {qual: q.arquivos.endereco(nome, criar) for qual, (nome, criar) in MP3.items()}
    som = q.texto("sons.menus")

    def botao(acao):
        return q.texto("sons.qual", acao=q.texto(f"sons.{acao}"), som=som)

    def abrir_sons():
        contar_sons(q)
        q.menu("ajustes.titulo")
        q.tocar("button", "f.efeitos_sonoros.nome")
        exigir(q.achar("switch", "sons.ligar"), "a tela dos sons não abriu")
        if not q.marcada("switch", "sons.ligar"):
            q.tocar("switch", "sons.ligar")
        exigir(q.achar_nome("button", botao("ouvir")), "com os sons ligados, os botões de ouvir não apareceram")

    def nome():
        return q.tela.avaliar(f"document.querySelector({json.dumps('[aria-label=' + json.dumps(botao('ouvir'), ensure_ascii=False) + ']')}).closest('div:has(bdi)').querySelector('bdi').textContent")

    def conferir(quando, meu):
        """O nome na tela e o som que toca mesmo."""
        quer = MP3["bom"][0] if meu else q.texto("sons.do_app")
        exigir(esperar(lambda: nome() == quer, 8), f"{quando}: a tela devia dizer “{quer}”, e diz “{nome()}”")
        # O primeiro toque ainda pode estar abrindo a saída de áudio.
        for vez in range(2):
            antes = sons(q)
            q.tocar_nome("button", botao("ouvir"))
            if saida_de_som(q) != "running":
                esperar_saida(q)
            # O botão tem o som dele, e o pedido vem junto.
            if esperar(lambda: sons(q) >= antes + 2, 3):
                break
        tocados = q.tela.avaliar(f"__tocados.slice({antes})")
        tocou = any(abs(t - MEU) < 0.3 for t in tocados)
        exigir(len(tocados) > 1, f"{quando}: tocar em Ouvir não tocou o som; só saiu {tocados}")
        exigir(tocou is meu, f"{quando}: devia tocar {'o da pessoa' if meu else 'o do app'}, e tocaram sons de {[round(t, 2) for t in tocados]} s")

    def usar(qual, recusa=None):
        q.tocar_nome("button", botao("usar_mp3"))
        q.escolher_arquivo(MP3[qual][0], enderecos[qual])
        if recusa:
            frase = q.texto("sons.recusa_" + recusa)
            exigir(esperar(lambda: frase in q.tela.avaliar("document.body.innerText"), 10), f"o MP3 {qual} não foi recusado com “{frase}”")

    def fechar_e_abrir():
        q.matar()
        q.abrir_app()
        abrir_sons()

    try:
        abrir_sons()
        conferir("antes de trocar", False)
        usar("bom")
        conferir("com o MP3 bom", True)
        for qual, recusa in (("falso", "ruim"), ("adulterado", "ruim"), ("grande", "grande"), ("longo", "longo")):
            usar(qual, recusa)
            conferir(f"depois de recusar o {qual}", True)
        fechar_e_abrir()
        conferir("depois de recusar o longo e reabrir", True)
        q.tocar_nome("button", botao("original"))
        conferir("de volta ao original", False)
        usar("longo", "longo")
        conferir("sem nenhum antes, depois de recusar o longo", False)
        fechar_e_abrir()
        conferir("sem nenhum antes, depois de reabrir", False)
        guardados = q.cmd("sons_listar")
        exigir(not guardados, f"o recusado ficou guardado: {guardados}")
        sem_audio = q.tela.avaliar("window.__semSaida === true")
    finally:
        q.recusa("som_remover", tipo="menus")
        q.cmd("funcao_ligar", id="efeitos_sonoros", ligada=False)
        q.reabrir()
    return "o bom toca com o nome na tela; falso, com a etiqueta adulterada, com mais de 1 MB e com mais de 5 s são recusados, e o de antes volta" + (
        "; sem saída de áudio aqui, contei as ordens de tocar" if sem_audio else "")
