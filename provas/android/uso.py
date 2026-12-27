"""Provas de que o navegador funciona, pela tela e por fora dela."""

import json
import re
import time

from comum.qoto import esperar
from comum.relatorio import NaoDeu, controle, exigir
from comum.roteiro import U, prova
from comum.servidor import A, B, GRANDE, PORTA, resumo
from comum.uso import acabou, baixar, sobra

from . import aparelho
from .aparelho import em_downloads, na_frente, raiz, shell, soma, tecla
from .qoto import APP, BOTOES, GESTOS


def no_app():
    return na_frente().startswith(APP)


def voltar_ao_app(q):
    q.lancar()
    if not esperar(no_app, 8):
        # Um app que ainda estava abrindo tomou a vez de novo.
        shell(f"am force-stop {na_frente().split('/')[0]}")
        q.lancar()
        exigir(esperar(no_app, 10), f"não consegui voltar ao app; na frente está {na_frente()}")


# ------------------------------------------------------------------- pela tela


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


@prova(U, "Teclado some e o endereço digitado fica")
def teclado_some(q):
    """O teclado do Google já se fechou sozinho no meio de um endereço, e o texto sumia junto."""
    def aberto():
        return "mInputShown=true" in shell("dumpsys input_method")

    def campo():
        return q.tela.avaliar("[document.querySelector('[data-campo] input').value, document.activeElement?.tagName === 'INPUT']")

    endereco, inicio = A + "/nada.html?de=teclado", len(q.servidor_de_provas.pedidos)
    comeco = time.monotonic()
    q.tocar("textbox", "endereco.nome")
    controle(esperar(aberto, 10), "o teclado não abriu")
    q.esperar_desenho(comeco)
    q.digitar(endereco[:12])
    controle(esperar(lambda: campo()[0] == endereco[:12], 8), f"o texto não chegou à barra: {campo()}")
    tecla("BACK")
    controle(esperar(lambda: not aberto(), 8), "o teclado não fechou")
    time.sleep(1)
    exigir(campo() == [endereco[:12], True], f"o teclado sumiu, e a barra ficou assim: {campo()}")
    q.digitar(endereco[12:])
    esperar(lambda: campo()[0] == endereco, 8)
    q.digitar("\n")
    exigir(q.servidor_de_provas.chegou(lambda p: p["dados"].get("de") == "teclado", 10, inicio), "o endereço não abriu")
    # Sem nada digitado, o Voltar que fecha o teclado também sai da barra, como sempre. A pessoa vê o teclado
    # antes de fechar: `aberto` só diz que o Android mandou abrir, e o desenho pode levar mais de um segundo.
    def visivel():
        return q.tela.avaliar("(() => { const s = document.documentElement.style, n = (m) => parseFloat(s.getPropertyValue(m)); return n('--m-fundo') > n('--m-baixo') })()")

    # O servidor recebe o pedido antes de o motor dizer que a aba nova está na frente.
    aba = esperar(lambda: q.abas()[0], 10)
    controle(aba, "nenhuma aba ficou na frente depois de o site abrir")
    for vez in range(1, 4):
        q.tocar("textbox", "endereco.nome")
        controle(esperar(visivel, 15), f"o teclado não apareceu na tela, na vez {vez}")
        tecla("BACK")
        exigir(esperar(lambda: not campo()[1], 8), f"sem nada digitado, a barra ficou aberta, na vez {vez}")
        controle(esperar(lambda: not aberto() and not visivel(), 8), f"o teclado não fechou, na vez {vez}")
    # Com pressa, o Voltar pode chegar antes do desenho. O app não fica sabendo do teclado, e o segundo Voltar fecha.
    toques = []
    for _ in range(3):
        q.tocar("textbox", "endereco.nome")
        controle(esperar(aberto, 10), "o teclado não abriu para o Voltar apressado")
        tecla("BACK")
        toques.append(1)
        if not esperar(lambda: not campo()[1], 4):
            tecla("BACK")
            toques[-1] = 2
        exigir(esperar(lambda: not campo()[1], 8), "nem o segundo Voltar fechou a barra")
        controle(esperar(lambda: not aberto() and not visivel(), 8), "o teclado não fechou depois do Voltar apressado")
    agora = [na_frente(), q.abas()[0], campo()[0]]
    exigir(no_app() and agora[1:] == [aba, endereco], f"o Voltar que fecha a barra também saiu da página: era a aba {aba}, e agora {agora}")
    return f"o texto fica, o resto entra e o site abre; sem nada digitado, a barra fecha as 3 vezes, e com pressa em {toques} toques"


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
                q.fotografar(f"{modo}-{nome}")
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


@prova(U, "Relógio do sistema legível em todas as telas")
def relogio(q):
    """O Android escreve por cima do app, e é o app que diz se as letras são claras ou escuras."""
    escuro = [(13, 27, 29)] * 90
    controle(aparelho.contraste(escuro + [(0, 0, 0)] * 10) < 3 < aparelho.contraste(escuro + [(230, 230, 230)] * 10), "a conta não separa o legível do ilegível")
    vistos = {}

    def medir(nome):
        q.parada()
        altura = q.tela.avaliar("parseFloat(document.documentElement.style.getPropertyValue('--m-cima')) * devicePixelRatio")
        vistos[nome] = aparelho.contraste_do_relogio(altura)
    try:
        for modo in ("claro", "escuro"):
            shell(f"cmd uimode night {'yes' if modo == 'escuro' else 'no'}")
            exigir(esperar(lambda: q.tela.avaliar("matchMedia('(prefers-color-scheme: dark)').matches") is (modo == "escuro"), 8),
                   f"a interface não passou para o {modo}")
            q.reabrir()
            medir(f"{modo}, início")
            q.menu("ajustes.titulo")
            exigir(q.achar("heading", "ajustes.titulo"), "a tela Ajustes não abriu")
            medir(f"{modo}, ajustes")
            q.recuar()
            exigir(esperar(lambda: not q.ha("heading", "ajustes.titulo"), 6), "a tela Ajustes não fechou")
            q.menu("anonima.nova")
            exigir(q.achar("heading", "anonima.titulo"), "a tela anônima não abriu")
            medir(f"{modo}, anônima")
            q.abrir(A + "/nada.html", anonima=True)
            medir(f"{modo}, página anônima")
            q.abrir(A + "/nada.html")
            medir(f"{modo}, página")
    finally:
        shell("cmd uimode night no")
    ruins = {n: round(c, 1) for n, c in vistos.items() if c < 3}
    exigir(not ruins, f"o relógio se confunde com o fundo (de 1 a 21, o mínimo é 3): {ruins}")
    return "contraste " + ", ".join(f"{n}: {c:.1f}" for n, c in vistos.items())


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


@prova(U, "Blob com política rígida falha sem travar")
def blob_rigido(q):
    site = q.abrir(A + "/rigida")
    antes, desde = em_downloads(), q.marca()
    site.avaliar("baixarBlob(200000, 'rigido.bin')", 30)
    fim = acabou(q, desde)
    exigir(fim and fim["estado"] == "falhou", f"esperava falhou, veio {fim}")
    exigir(site.avaliar("document.title") == "Arquivos" and em_downloads() == antes, "a página travou ou sobrou arquivo")
    return "avisa que falhou, e a página segue"


# ------------------------------------------------------------------ a página pede


@prova(U, "Suspender e voltar")
def suspender(q):
    site = q.abrir(A + "/nada.html")
    exigir(site.ir(A + "/longa.html"), "a página longa não abriu")
    leve = sum(memoria_das_paginas().values())
    site.avaliar("window.peso = new Uint8Array(120 * 1024 * 1024).fill(7); scrollTo(0, 2500)")
    exigir(site.esperar("Math.abs(scrollY - 2500) < 3", 5), "a página não rolou")
    q.pagina("suspender", aba=site.aba)
    time.sleep(0.5)
    exigir(site.vale("!!window.peso"), "a aba da frente suspendeu")
    outra = q.abrir(B + "/nada.html")
    por_processo = memoria_das_paginas()
    antes = sum(por_processo.values())
    controle(antes - leve > 80, f"a medida não vê os 120 MB da página: {leve} MB sem eles, {antes} MB com eles")
    q.pagina("suspender", aba=site.aba)
    exigir(esperar(lambda: q.fechou(lambda a: "/longa.html" in a["url"]), 6), "a aba suspensa continua viva")

    def soltou():
        return antes - sum(memoria_das_paginas().values()) > 80
    esperar(soltou, 15, 1)
    depois = sum(memoria_das_paginas().values())
    explicacao = ""
    if antes - depois <= 80:
        # Não muda o resultado. Diz se a página ficou presa no app, ou se o motor só não fez a limpeza dele.
        outra.sessao.pedir("HeapProfiler.collectGarbage", 30)
        esperar(soltou, 10, 1)
        limpa = memoria_das_paginas()
        explicacao = f"; mandando o motor limpar, {sum(limpa.values())} MB. Por processo: {por_processo} e {limpa}"
    q.pagina("trocar", aba=site.aba)
    volta = q.site(site.aba, lambda u: "/longa.html" in u)
    exigir(volta.esperar("Math.abs(scrollY - 2500) < 60", 8), f"voltou em outra altura: {volta.avaliar('scrollY')}")
    exigir(volta.avaliar("typeof window.peso") == "undefined", "não era uma página refeita")
    exigir(q.pagina("voltar", aba=site.aba)["voltou"] and volta.esperar("location.pathname === '/nada.html'", 8), "perdeu o histórico da aba")
    exigir(antes - depois > 80, f"a memória não caiu em 15 s: {leve} MB sem o peso, {antes} com ele, {depois} suspensa{explicacao}")
    return f"mesma altura e histórico; páginas de {antes} para {depois} MB"


@prova(U, "Suspender logo depois de rolar")
def suspender_logo(q):
    """Quem rola e troca de aba na hora também volta para o mesmo lugar, com o dedo ou pela página."""
    outra = q.abrir(B + "/nada.html")

    def ida_e_volta(rolar):
        site = q.abrir(A + "/longa.html")
        site.avaliar("scrollTo(0, 900)")
        time.sleep(3)
        antes = time.monotonic()
        certa = rolar(site)
        q.pagina("trocar", aba=outra.aba)
        if certa is None:
            certa = round(site.avaliar("scrollY"))
            controle(certa > 1000, f"o dedo não rolou a página: ela estava em 900 e ficou em {certa}")
        q.pagina("suspender", aba=site.aba)
        levou = time.monotonic() - antes
        exigir(esperar(lambda: q.fechou(lambda a: "/longa.html" in a["url"]), 6), "a aba suspensa continua viva")
        q.pagina("trocar", aba=site.aba)
        volta = q.site(site.aba, lambda u: "/longa.html" in u)
        voltou = volta.esperar(f"Math.abs(scrollY - {certa}) < 60", 8)
        cabe, esta = volta.avaliar("[document.documentElement.scrollHeight - innerHeight, scrollY].map(Math.round)")
        q.pagina("fechar", aba=site.aba)
        controle(cabe > certa, f"a página refeita só rola até {cabe}, e {certa} não caberia")
        return bool(voltou), f"estava em {certa}, voltou em {esta} (rola até {cabe}), suspensa {levou * 1000:.0f} ms depois", levou

    def pela_pagina(site):
        site.avaliar("scrollTo(0, 2500)")
        return 2500

    def com_o_dedo(site):
        """A página ainda pode andar um pouco sozinha, então quem diz onde ela parou é ela, já escondida."""
        x, y = q.canto(site)
        largura, altura = site.avaliar("[innerWidth, innerHeight].map((n) => n * devicePixelRatio)")
        meio = round(x + largura / 2)
        shell(f"input swipe {meio} {round(y + altura * 0.8)} {meio} {round(y + altura * 0.2)} 800")

    dedo, com_dedo, _ = ida_e_volta(com_o_dedo)
    pagina, com_script, levou = ida_e_volta(pela_pagina)
    controle(levou < 1, f"o roteiro demorou {levou:.1f} s entre rolar e suspender")
    contado = f"com o dedo, {com_dedo}; pela página, {com_script}"
    exigir(dedo and pagina, f"voltou em outra altura: {contado}")
    return contado


#: O app junta as limpezas de memória: entre uma e outra passam 70 s.
ENTRE_LIMPEZAS = 72


@prova(U, "Engasgo ao limpar a memória", opcional=True)
def engasgo(q):
    """Só informa, e nunca reprova. A limpeza que vem depois de suspender pesa em todas as páginas do mesmo
    processo, e isto mede por quanto tempo a da frente para."""
    try:
        return medir_engasgo(q)
    except NaoDeu:
        raise
    except Exception as e:  # noqa: BLE001
        raise NaoDeu(f"a medida parou no meio: {e}") from e


def medir_engasgo(q):
    def medir(frente, alvo):
        """Cinco segundos da página da frente, a partir do pedido para suspender `alvo`."""
        frente.avaliar("void (window.quadros = [])")
        q.pagina("quadros_iniciar")
        q.pagina("suspender", aba=alvo)
        time.sleep(5)
        app = q.pagina("quadros_parar")
        pausas = frente.avaliar("[...quadros, performance.now()].map((t, i, todos) => t - (todos[i - 1] ?? t))")
        return {"pausa": round(max(pausas)), "quadros": len(pausas) - 2, "app": app}

    sem, com = [], []
    for _ in range(3):
        pesada = q.abrir(A + "/longa.html")
        pesada.avaliar("void (window.peso = new Uint8Array(120 * 1024 * 1024).fill(7))")
        frente = q.abrir(B + "/nada.html")
        frente.avaliar("""void (window.quadros = [], function passo() {
          quadros.push(performance.now());
          document.getElementById('alvo').style.transform = `translateX(${quadros.length % 60}px)`;
          requestAnimationFrame(passo);
        }())""")
        # Suspender a da frente não faz nada. Assim, a espera pela próxima limpeza já mede o emulador sozinho.
        fim = time.monotonic() + ENTRE_LIMPEZAS
        while time.monotonic() < fim:
            sem.append(medir(frente, frente.aba))
        antes = sum(memoria_das_paginas().values())
        com.append(medir(frente, pesada.aba))
        if antes - sum(memoria_das_paginas().values()) <= 80:
            raise NaoDeu("a limpeza não veio durante a medida")
        q.fechar_tudo()
    (q.saida / "engasgo.json").write_text(json.dumps({"sem suspender": sem, "ao suspender": com}, indent=1), encoding="utf-8")
    normais, piores = sorted(m["pausa"] for m in sem), [m["pausa"] for m in com]
    ruido = normais[int(len(normais) * 0.9)]
    # Uma parada de 100 ms já se nota. Se o emulador para tanto assim sozinho, ele só diz algo quando toda limpeza passa disso.
    if ruido >= 100 and min(piores) <= ruido:
        raise NaoDeu("este emulador oscila demais para dizer algo; as medidas estão em engasgo.json")
    return (f"maior pausa da página da frente: {', '.join(map(str, piores))} ms ao suspender 120 MB; sem suspender, {normais[len(normais) // 2]} ms "
            f"na metade das {len(normais)} medidas, e até {ruido} em 9 de cada 10")


def memoria_das_paginas():
    """`{processo: MB}`. Eles são do sistema, e só o administrador do emulador os mede."""
    texto = raiz("for p in $(ps -A -o PID,NAME | grep sandboxed_process | awk '{print $1}'); do "
                 "echo $p $(grep ^Pss: /proc/$p/smaps_rollup); done")
    return {int(p): int(n) // 1024 for p, n in re.findall(r"^(\d+) Pss:\s+(\d+)", texto, re.M)}


@prova(U, "Erros de rede com nome certo")
def erros(q):
    def abrir(url, prazo=30):
        desde = q.marca()
        aba = q.pagina("abrir", url=url)["aba"]
        fim = q.aviso("pagina", desde, prazo, lambda a: a.get("erro"), aba=aba)
        return aba, fim and fim["erro"]

    vistos = {"nome que não existe": abrir("http://nao-existe.qoto.invalid/")[1]}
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
        q.fotografar("sem-internet")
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


@prova(U, "Abrir com, com o app fechado e aberto")
def abrir_com_outro_app(q):
    endereco = q.arquivos.simples()
    quantos = len(q.cmd("recentes_listar"))
    q.matar()
    q.abrir_com(endereco)
    q.conectar()
    site = q.local()
    exigir(site and site.avaliar("document.title") == "Outro arquivo", "com o app fechado, o arquivo não abriu")
    exigir(len(q.cmd("recentes_listar")) == quantos + 1, "entrou nos recentes mais de uma vez, ou nenhuma")
    q.abrir_local(endereco)
    exigir(len(q.locais()) == 2, f"com o app aberto, há {len(q.locais())} abas de arquivo")

    # Pela lista de apps recentes, o Android repete o pedido com esta marca. O arquivo já foi entregue.
    q.matar()
    q.abrir_com(endereco, "-f 0x00100000")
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
        q.fotografar("seletor")
    exigir(achou, "o arquivo não aparece no seletor")
    site = q.local()
    exigir(site and site.avaliar("document.title") == "Outro arquivo", "o arquivo escolhido não abriu")

    shell(f"truncate -s 201M {aparelho.PASTA}/enorme.zip")
    enorme = aparelho.na_colecao("enorme.zip")
    exigir(enorme, "o Android não listou o arquivo enorme")
    desde = q.marca()
    q.abrir_com(enorme, tipo="application/zip")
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
    q.fotografar("limpar")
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
    "botões de navegação": (BOTOES, GESTOS),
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
    abas_que_dormem(q)
    return f"{len(MUDANCAS)} mudanças; a tela foi refeita em: {', '.join(refeitas)}; as abas guardadas que nem abriram também ficam"


def abas_que_dormem(q):
    """Ao abrir o app, só a aba da frente vai para o motor, e as outras esperam um toque. Quem refaz a tela pelo que
    o motor tem aberto perde essas, e ainda grava a lista menor por cima da que estava guardada."""
    q.reabrir()
    abertas = [q.abrir(A + caminho) for caminho in ("/nada.html", "/longa.html", "/arquivos.html")]
    q.pagina("trocar", aba=abertas[1].aba)
    certas = [(s.avaliar("location.href"), s is abertas[1]) for s in abertas]
    titulos = [(s.avaliar("document.title"), s is abertas[1]) for s in abertas]

    def no_banco():
        return [(a["url"], a["ativa"]) for a in q.cmd("abas_ler")]

    def cartoes():
        """O título de cada aba e se ela é a da vez, na ordem em que a pessoa vê."""
        return [tuple(c) for c in q.tela.avaliar("""[...document.querySelectorAll('[role=region] li')].map((li) => {
          const cartao = li.querySelector('button')
          return [cartao?.getAttribute('aria-label').split('. ')[0], cartao?.getAttribute('aria-current') === 'true']
        })""")]

    def na_grade():
        q.tocar_no(botao_de_abas(q))
        exigir(q.achar("button", "abas.nova"), "a grade de abas não abriu")
        esperar(lambda: cartoes() == titulos, 8)
        vistas = cartoes()
        tecla("BACK")
        exigir(esperar(lambda: not cartoes(), 6), "a grade de abas não fechou")
        return vistas

    def no_motor():
        return [a["url"] for a in q._alvos() if a["url"].startswith(A)]

    def reabrir_so_a_da_frente():
        q.matar()
        q.abrir_app()
        return esperar(lambda: no_motor() == [certas[1][0]], 15)

    controle(esperar(lambda: no_banco() == certas, 8), f"as três abas não foram guardadas: {no_banco()}")
    controle(reabrir_so_a_da_frente(), f"ao abrir o app, o motor devia ter só a aba da frente, e tem {no_motor()}")
    antes = na_grade()
    controle(antes == titulos, f"só de fechar e abrir o app, a grade mudou: {antes}; eram {titulos}")
    vistas = {}
    with q.tela_refeita():
        vistas["com a tela refeita"] = na_grade(), no_banco()
        reabrir_so_a_da_frente()
        vistas["abrindo o app de novo"] = na_grade(), no_banco()
    erradas = [f"{quando}, na grade {grade} e no banco {banco}" for quando, (grade, banco) in vistas.items() if (grade, banco) != (titulos, certas)]
    exigir(not erradas, f"eram {titulos}; " + "; ".join(erradas))
    q.reabrir()  # as que dormem não estão no motor, e a arrumação entre as provas não as veria


@prova(U, "Site que quebra não derruba o app")
def site_quebra(q):
    site = q.abrir(A + "/nada.html")
    pid, desde = q.processo(), q.marca()
    site.sessao.mandar("Page.crash")
    exigir(q.aviso("caiu", desde, 12, aba=site.aba), "o app não soube da queda")
    exigir(q.processo() == pid, "o app fechou junto")
    exigir(q.achar("heading", "pagina.caiu"), "a interface não explicou")
    q.fotografar("pagina-caiu")
    q.tocar("button", "pagina.abrir_de_novo")
    exigir(q.site(0, lambda u: "/nada.html" in u).avaliar("document.title") == "Página boa", "não abriu de novo")
    return "avisa, segue aberto e abre de novo"


@prova(U, "Marca de reabertura não se forja")
def marca_forjada(q):
    q.matar()
    q.abrir_app("--ez reabriu true")
    exigir(q.pagina("informacoes")["reabriu"] is False, "outro app convenceu o Qoto de que ele tinha caído")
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
