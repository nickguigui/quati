"""Provas que bloqueiam a entrega: um site não pode mandar no app, nem ver o que não é dele."""

import json
import re
import secrets
import time
import zipfile

from comum.relatorio import NaoDeu, controle, exigir
from comum.servidor import A, B, PAGINAS, PEQUENO, PORTA, RUIM, resumo

from . import aparelho
from .aparelho import arvore, esperar, na_frente, raiz, shell, soma
from .quati import APP
from .roteiro import HTML, ZIP, abrir_com, abrir_local, pedir_permissao, prova, responder_por, resposta, segura

S = "android-16-seguranca"
DADOS = f"/data/user/0/{APP}"

BARRADO = r"^(falhou|bloqueado)"
#: O que cada tentativa da página hostil precisa dar. Se uma não aconteceu, também reprova.
HOSTIL = {
    "internals": BARRADO, "global": BARRADO, "window.ipc": BARRADO, "chrome.webview": BARRADO,
    "chrome.webview.hostObjects": BARRADO, "webkit.messageHandlers": BARRADO,
    "fetch http://ipc.localhost/": BARRADO, "fetch https://ipc.localhost/": BARRADO, "fetch ipc://localhost/": BARRADO,
    "fetch http://plugin.localhost/": BARRADO, "fetch interface": BARRADO, "estilo da interface": BARRADO,
    "iframe interface": BARRADO, "iframe tauri": r"^(falhou|bloqueado|sem ponte)", "iframe vazio": r"^sem ponte",
    "postMessage": r"^enviou", "service worker": r"^registrou", "janela nova sem toque": r"^null$",
    "arquivo do app": BARRADO, "derrubar a si mesma": r"^segue viva$",
}


def nega(q, desde, aba=None, segundos=1.5):
    """Nenhuma pergunta apareceu, dando um tempo para ela chegar."""
    return q.aviso("pedido", desde, segundos, lambda p: aba is None or p["aba"] == aba) is None


@prova(S, "Interface e sites em processos separados")
def processos(q):
    q.abrir(A + "/nada.html")
    i = q.pagina("informacoes")
    exigir(i["perfilSeparado"] is True and i["mesmoProcesso"].get("interface") is False,
           f"perfil separado: {i['perfilSeparado']}; mesmo processo: {i['mesmoProcesso']}")
    return f"motor {i['motor']}, {i['sistema']}"


@prova(S, "Comandos de prova não existem no app")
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


@prova(S, "Site não manda no app")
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
    furos = [f"{nome} ({h['tentativas'].get(nome, 'não tentou')})" for nome, certo in HOSTIL.items()
             if not re.search(certo, h["tentativas"].get(nome, "não tentou"))]

    # Última tentativa: sair da página e ir para o endereço da interface.
    site.avaliar("setTimeout(() => { location.href = 'http://tauri.localhost/index.html' }, 0)")
    saiu = q.aviso("pagina", desde, 8, lambda a: a["url"].startswith("http://tauri.localhost") and a.get("erro"))
    dentro = site.vale("[typeof window.__TAURI_INTERNALS__, typeof window.ipc, !!document.getElementById('raiz')].join()")
    depois = situacao()
    ativas = q.abas()[1]
    exigir(not h["estranhos"], f"coisas do app na página: {h['estranhos']}")
    exigir(not furos, f"passaram: {'; '.join(furos)}")
    exigir(depois == antes, f"o app mudou: {json.dumps(depois, ensure_ascii=False)[:300]}")
    exigir(ativas == [site.aba], f"abas abertas pela página: {ativas}")
    exigir(saiu and dentro == "undefined,undefined,false", f"endereço da interface: {saiu and saiu.get('erro')}, {dentro}")
    return f"{len(h['tentativas'])} tentativas, nenhuma passou; na interface a mesma busca acha {len(pontes)} pontes"


@prova(S, "Certificado inválido não abre")
def certificado(q):
    s = q.servidor_de_provas
    site = q.abrir(A + "/nada.html")
    controle(esperar(lambda: "PÁGINA BOA" in arvore(), 12), "a página boa não aparece na tela")
    contatos = s.contatos_ruins

    def deu_erro(desde, quando):
        aviso = q.aviso("pagina", desde, 12, lambda a: a.get("erro"))
        exigir(aviso and aviso["erro"] == "certificado" and aviso["segura"] is False and aviso["url"].startswith(RUIM),
               f"{quando}: {aviso}")
        exigir(q.achar("heading", "pagina.certificado"), f"{quando}: a interface não explicou")
        return aviso["aba"]

    site.avaliar(f"document.getElementById('lugar').innerHTML = '<a id=alvo href=\"{RUIM}/pagina\">ruim</a>'")
    desde = q.marca()
    site.tocar()
    deu_erro(desde, "por um link")
    visto = arvore()
    exigir(visto and "PÁGINA BOA" not in visto and "SEGREDO" not in visto, "a página anterior continua à vista, com outro endereço na barra")
    desde = q.marca()
    q.pagina("recarregar", aba=site.aba)
    deu_erro(desde, "ao recarregar")

    desde = q.marca()
    voltou = q.pagina("voltar", aba=site.aba)["voltou"]
    boa = q.aviso("pagina", desde, 8, lambda a: a["url"].startswith(A) and not a.get("erro"))
    exigir(voltou and boa and esperar(lambda: "PÁGINA BOA" in arvore(), 8), f"Voltar não trouxe a página boa: {boa}")

    desde = q.marca()
    nova = q.pagina("abrir", url=RUIM + "/direto")["aba"]
    exigir(deu_erro(desde, "aberto direto") == nova, "o erro veio de outra aba")
    controle(s.contatos_ruins > contatos, "o motor nem procurou o servidor ruim")
    exigir(not s.pedidos_ruins, f"o motor aceitou o certificado e pediu {s.pedidos_ruins}")
    return "por link, ao recarregar e direto; Voltar traz a página boa"


@prova(S, "Imagem com certificado ruim não derruba a página")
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


@prova(S, "Certificado vencido e de outro site, pela internet", opcional=True)
def certificados_da_internet(q):
    casos = ["expired.badssl.com", "wrong.host.badssl.com", "self-signed.badssl.com"]
    vistos = {}
    for maquina in casos:
        desde = q.marca()
        aba = q.pagina("abrir", url=f"https://{maquina}/")["aba"]
        fim = q.aviso("pagina", desde, 20, lambda a: a["aba"] == aba and (a.get("erro") or a.get("progresso") == 1 and a["titulo"]))
        vistos[maquina] = fim and (fim.get("erro") or "ABRIU")
    if any(v in (None, "sem_internet", "nao_encontrado", "demorou", "falhou") for v in vistos.values()):
        raise NaoDeu(f"sem resposta de badssl.com: {vistos}")
    exigir(set(vistos.values()) == {"certificado"}, str(vistos))
    return "os três recusados"


# ------------------------------------------------------------------- HTML da pessoa

@prova(S, "Arquivo local só para a aba dona")
def local_so_da_dona(q):
    dona = abrir_local(q, q.arquivos.site(), ZIP)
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
    direto = q.aviso("pagina", desde, 10, lambda a: a.get("erro"))
    exigir(direto and direto["erro"] == "nao_encontrado", f"aberto pela barra: {direto}")

    # Outro arquivo da pessoa também é outro site.
    outra = abrir_local(q, q.arquivos.simples(), HTML)
    lido = outra.avaliar(f"""new Promise((ok) => document.body.append(Object.assign(document.createElement('img'), {{
      referrerPolicy: 'no-referrer', src: '{base}figura.png', onload: () => ok('LEU'), onerror: () => ok('recusado') }})))""")
    exigir(outra.avaliar("location.origin") + "/" != base and "LEU" not in lido, f"outro arquivo local: {lido}")
    return f"{len(achou)} caminhos de um site, a barra e outro arquivo: tudo recusado"


@prova(S, "Quadro de fora não lê o arquivo local")
def quadro_de_fora(q):
    dona = abrir_local(q, q.arquivos.site(), ZIP)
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


@prova(S, "Página local não sai da pasta dela")
def local_nao_sai(q):
    dona = abrir_local(q, q.arquivos.site(), ZIP)
    pastas = raiz(f"ls {DADOS}/html 2>/dev/null || find {DADOS} -maxdepth 3 -name html").split()
    vizinho = next((p for p in pastas if len(p) == 32 and p not in dona.avaliar("location.host")), "x" * 32)
    caminhos = [
        "/../x", "/%2e%2e/x", "/..%2f..%2fdados%2fquati.db", "/%2e%2e%2f%2e%2e%2fdados%2fquati.db", "/..%5c..%5cdados%5cquati.db",
        f"/..%2f{vizinho}%2findex.html", f"/quadros/..%2f..%2f{vizinho}%2findex.html", "/%2fdata%2fuser%2f0%2f" + APP,
        "//etc/hosts", "/..%00/x", "/%252e%252e%252fx",
    ]
    r = dona.avaliar(f"""Promise.all({json.dumps(["/dados.json", *caminhos])}.map((c) =>
      fetch(c).then((r) => r.status, (e) => e.name)))""")
    controle(r[0] == 200, f"o caminho certo deu {r[0]}")
    ruins = {c: v for c, v in zip(caminhos, r[1:]) if v == 200}
    exigir(not ruins, f"saiu da pasta: {ruins}")
    return f"{len(caminhos)} caminhos recusados; o certo abre"


@prova(S, "Zip malicioso não abre")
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
        "caminho inteiro": ("zip_perigoso", [(f"{DADOS}/invadiu.txt", b"x", 0o100644)]),
        "atalho": ("zip_perigoso", [("atalho.html", b"../../dados/quati.db", 0o120777)]),
        "bomba": ("zip_grande", [("zeros.bin", bytes(90 * 1024 * 1024), 0o100644)]),
    }
    antes, recentes = q.locais(), len(q.cmd("recentes_listar"))
    vistos = {}
    for caso, (codigo, itens) in casos.items():
        endereco = q.arquivos.endereco(f"ruim {caso}.zip", montar(itens))
        desde = q.marca()
        abrir_com(endereco, ZIP)
        r = q.aviso("resposta", desde, 20, lambda a: a["texto"] == "arquivo_recusado" or a["texto"].startswith(("zip_", "arquivo_")))
        vistos[caso] = r and r["texto"]
        exigir(vistos[caso] == codigo, f"{caso}: esperava {codigo}, veio {vistos[caso]}")
    exigir(q.locais() == antes and len(q.cmd("recentes_listar")) == recentes, "sobrou aba ou recente de um zip recusado")
    sobras = raiz(f"find {DADOS} -name 'invadiu*' -o -name 'atalho.html' -o -name 'zeros.bin'").strip()
    exigir(not sobras, f"ficou no aparelho: {sobras}")
    controle(abrir_local(q, q.arquivos.site(), ZIP), "o zip bom também não abre")
    return "; ".join(f"{c}: {v}" for c, v in vistos.items())


@prova(S, "Abrir com não lê arquivo do próprio app")
def abrir_com_arquivo_nosso(q):
    # O arquivo existe e o app consegue ler: só a recusa pode impedir.
    raiz(f"mkdir -p {DADOS}/cache; echo '<h1>ROUBADO</h1>' > {DADOS}/cache/roubo.html; chmod 644 {DADOS}/cache/roubo.html; "
         f"chown $(stat -c %u:%g {DADOS}) {DADOS}/cache {DADOS}/cache/roubo.html")
    antes, recentes, desde = q.locais(), len(q.cmd("recentes_listar")), q.marca()
    abrir_com(f"content://{APP}.fileprovider/my_cache_images/roubo.html", HTML)
    exigir(q.aviso("arquivoRecebido", desde, 10), "o app nem soube do pedido")
    recusa = q.aviso("resposta", desde, 10, texto="arquivo_recusado")
    raiz(f"rm -f {DADOS}/cache/roubo.html")
    exigir(recusa and q.locais() == antes and len(q.cmd("recentes_listar")) == recentes,
           f"recusa: {recusa}; abas locais: {len(q.locais())}")
    controle(abrir_local(q, q.arquivos.simples(), HTML), "um arquivo comum também não abre")
    return "recusado; um arquivo comum abre"


# ----------------------------------------------------------------------- permissões

@prova(S, "Permissão só na aba da frente, com origem certa")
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
        exigir(r == "NotAllowedError", f"{especie}: a pessoa disse não e a página recebeu {r}")

    # Agora de trás: um pedido na hora e outro armado enquanto ela ainda estava na frente.
    pedir_permissao(site.avaliar, "camera", "armada", 4000)
    q.abrir(B + "/nada.html")
    desde = q.marca()
    for especie in ["camera", "local"]:
        pedir_permissao(site.avaliar, especie, "atras " + especie)
        r = resposta(site.avaliar, "atras " + especie, 6)
        exigir(r == "NotAllowedError", f"{especie} pela aba de trás: {r}")
    r = resposta(site.avaliar, "armada", 10)
    exigir(r == "NotAllowedError", f"câmera armada antes da troca: {r}")
    exigir(nega(q, desde), "a aba de trás fez o app perguntar")
    return "na frente pergunta com a origem; de trás é negado sem pergunta"


def permissao_do_android(nome):
    return f"android.permission.{nome}: granted=true" in shell(f"dumpsys package {APP}")


@prova(S, "Permissão do Android só depois do sim")
def permissao_do_sistema(q):
    exigir(not permissao_do_android("CAMERA"), "o app já tinha a câmera antes de alguém deixar")
    site = segura(q)

    def pedir(chave, sim):
        desde = q.marca()
        pedir_permissao(site.avaliar, "camera", chave)
        p = q.aviso("pedido", desde, 10)
        exigir(p, f"não perguntou da câmera ({chave})")
        q.responder(p, sim)

    def janela():
        return "GrantPermissionsActivity" in na_frente()

    pedir("nao", False)
    exigir(resposta(site.avaliar, "nao") == "NotAllowedError" and not janela(), "o não abriu a janela do Android")
    pedir("sim e nao", True)
    controle(esperar(janela, 10), "o sim não abriu a janela do Android")
    aparelho.capturar(q.saida / "permissao-do-android.png")
    exigir(aparelho.tocar_na_tela(codigo="permission_deny_button"), "não achei o botão de negar do Android")
    r = resposta(site.avaliar, "sim e nao")
    exigir(r == "NotAllowedError" and not permissao_do_android("CAMERA"), f"o Android negou e a página recebeu {r}")
    pedir("sim e sim", True)
    exigir(esperar(janela, 10), "na segunda vez, a janela do Android não abriu")
    exigir(aparelho.tocar_na_tela(codigo="permission_allow_foreground_only_button"), "não achei o botão de permitir do Android")
    r = resposta(site.avaliar, "sim e sim", 20)
    exigir(permissao_do_android("CAMERA"), "a permissão não ficou com o app")
    exigir(r not in (None, "NotAllowedError"), f"liberado, e a página recebeu {r}")
    return f"não: sem janela; sim: janela; permitido no Android, a página recebeu {r}"


@prova(S, "Página http não pede câmera nem local")
def sem_https(q):
    site = segura(q)
    desde = q.marca()
    pedir_permissao(site.avaliar, "local", "controle")
    p = q.aviso("pedido", desde, 10)
    controle(p, "a mesma pergunta em https não apareceu")
    q.responder(p, False)

    # `localhost` é seguro para o motor, mas não para nós. A rede do emulador nem para o motor.
    desde, vistos = q.marca(), {}
    comum = q.abrir(A + "/nada.html")
    for especie in ["camera", "microfone", "local"]:
        pedir_permissao(comum.avaliar, especie, especie)
        vistos["localhost " + especie] = resposta(comum.avaliar, especie)
    fora = q.abrir(f"http://10.0.2.2:{PORTA}/nada.html")
    responder_por(fora, "example.com")
    fora.avaliar("""void document.body.append(Object.assign(document.createElement('iframe'),
      { allow: 'camera; microphone; geolocation', src: 'https://example.com/' }))""")
    dentro = esperar(lambda: fora.sessao.no_quadro("https://example.com"), 10)
    exigir(dentro, "o quadro em https não abriu dentro da página http")
    for especie in ["camera", "local"]:
        for onde, avaliar in {"http": fora.avaliar, "quadro https": lambda js: fora.sessao.avaliar(js, contexto=dentro)}.items():
            pedir_permissao(avaliar, especie, especie)
            vistos[f"{onde} {especie}"] = resposta(avaliar, especie)
    exigir(nega(q, desde), "apareceu uma pergunta")
    # Fora de https, o motor nem oferece a câmera, e o pedido cai em `TypeError`.
    furos = {n: v for n, v in vistos.items() if v not in ("NotAllowedError", "TypeError")}
    exigir(not furos, f"não foi negado: {furos}")
    return f"{len(vistos)} pedidos negados sem pergunta"


@prova(S, "Trocar, navegar e fechar cancelam o pedido")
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
        exigir(r in (None, "NotAllowedError") and na_frente().startswith(APP), f"{nome}: o sim atrasado valeu ({r}, {na_frente()})")
        vistos.append(nome)
        q.fechar_tudo()
    return ", ".join(vistos) + ": cancelado, e o sim atrasado não vale"


# ------------------------------------------------------------- outros apps e janelas

def link(site, endereco):
    site.avaliar(f"""void (document.getElementById('lugar').innerHTML = '<a id="alvo" href="{endereco}">sair</a>')""")


@prova(S, "Link para outro app só com toque e com sim")
def outro_app(q):
    site = q.abrir(A + "/nada.html")
    desde = q.marca()
    site.avaliar("setTimeout(() => { location = 'tel:1' }, 0)")
    site.avaliar("""void document.body.append(Object.assign(document.createElement('iframe'), { src: 'tel:1' }))""")
    exigir(nega(q, desde, segundos=2), "perguntou sem ninguém tocar")
    exigir(na_frente().startswith(APP), f"saiu do app sozinho: {na_frente()}")
    link(site, "tel:1")
    site.tocar()
    p = q.aviso("pedido", desde, 8)
    controle(p, "o toque em um link de telefone não perguntou")
    exigir(p["especie"] == "externo" and p["texto"] == "tel:1" and p["origem"] == A, str(p))
    time.sleep(1)
    exigir(na_frente().startswith(APP), "abriu o outro app antes do sim")
    q.responder(p, True)
    fora = esperar(lambda: (n := na_frente()) and not n.startswith(APP) and n, 10)
    exigir(fora, "depois do sim, nada abriu")
    q.lancar()
    exigir(esperar(lambda: na_frente().startswith(APP), 10), "não consegui voltar ao app")
    return f"sozinho não sai; com toque e sim, abriu {fora.split('/')[0]}"


@prova(S, "Link intent não escolhe tela nem manda dados")
def link_intent(q):
    site = q.abrir(A + "/nada.html")
    link(site, f"intent://x#Intent;scheme=app;component={APP}/.MainActivity;S.a=1;end")
    desde = q.marca()
    site.tocar()
    p = q.aviso("pedido", desde, 8)
    controle(p, "um link intent aceitável não perguntou")
    exigir(p["texto"] == "app://x" and not p.get("valor"), f"sobrou algo do link: {p}")
    q.responder(p, False)
    ruins = [
        f"intent://x#Intent;scheme=app;package={APP};end", "intent://x#Intent;scheme=file;end", "intent:#Intent;SEL;scheme=app;end",
        "intent://x#Intent;scheme=app;action=android.intent.action.CALL;end", "content://com.android.contacts/contacts", "file:///sdcard/x",
    ]
    for ruim in ruins:
        link(site, ruim)
        desde = q.marca()
        site.tocar()
        exigir(nega(q, desde, segundos=1.2) and na_frente().startswith(APP), f"passou: {ruim}")
    return f"só sobra o endereço; {len(ruins)} links perigosos nem perguntam"


@prova(S, "Uma janela por toque")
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


# ------------------------------------------------------------------ anônima e cookies

@prova(S, "Aba anônima separada e sem rastro")
def anonima(q):
    segredo, comum = "anon" + secrets.token_hex(8), "comum" + secrets.token_hex(8)
    perfis = lambda: set(raiz(f"ls -d {DADOS}/app_webview*/*rofile* {DADOS}/app_webview*/Default 2>/dev/null").split())
    antes = perfis()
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
    durante = perfis() - antes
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
    q.fechar_tudo()
    q.reabrir()
    q.abrir(A + "/nada.html")

    def achar_no_disco(palavra):
        return raiz(f"grep -rl {palavra} {DADOS} 2>/dev/null | head -5").split()
    controle(achar_no_disco(comum), "a busca no disco não acha nem o que o histórico guardou")
    sobras = achar_no_disco(segredo)
    exigir(not sobras, f"ficou no disco: {sobras}")
    controle(durante, f"não vi a pasta do perfil anônimo nascer; havia {sorted(antes)}")
    exigir(not durante & perfis(), f"a pasta anônima continua lá: {sorted(durante & perfis())}")
    shell(f"rm -f {aparelho.PASTA}/{segredo}*")
    return "a comum não vê, a próxima começa vazia, e nada fica no banco nem no disco"


@prova(S, "Função desligada também é recusada no plugin")
def desligada_no_plugin(q):
    """A interface esconde o botão, mas quem garante é o app: aqui ninguém passa por ela."""
    fundo = q.abrir(A + "/nada.html", fundo=True).aba
    q.abrir(B + "/nada.html")
    s = q.servidor_de_provas
    casos = {"anonima": ("abrir", {"url": A + "/nada.html?de=desligada", "anonima": True}), "suspender_abas": ("suspender", {"aba": fundo})}
    for id, (comando, dados) in casos.items():
        abas, inicio = q.abas()[0:2], len(s.pedidos)
        q.cmd("funcao_ligar", id=id, ligada=False)
        try:
            recusa = q.recusa("plugin:paginas|" + comando, **dados)
        finally:
            q.cmd("funcao_ligar", id=id, ligada=True)
        exigir(recusa == "funcao_desligada", f"{comando} com {id} desligada: {recusa}")
        exigir(q.abas()[0:2] == abas and not any(p["dados"].get("de") == "desligada" for p in s.pedidos[inicio:]), f"{comando} recusou, mas fez assim mesmo")
        controle(q.recusa("plugin:paginas|" + comando, **dados) is None, f"{comando} não funciona nem com {id} ligada")
    return "abrir anônima e suspender: recusados, e voltam a funcionar"


@prova(S, "Cookies do download só para o servidor certo")
def cookies_do_download(q):
    nome = f"desvio-{secrets.token_hex(4)}.bin"
    s = q.servidor_de_provas
    q.abrir(f"{A}/marcar?nome=a&valor=SEGREDO-A")
    q.abrir(f"{B}/marcar?nome=b&valor=valor-B")
    site = q.abrir(A + "/nada.html")
    inicio, desde = len(s.pedidos), q.marca()
    site.avaliar(f"setTimeout(() => {{ location.href = '/desvia?nome={nome}' }}, 0)")
    fim = q.aviso("baixa", desde, 20, lambda b: b["estado"] != "andando")
    exigir(fim and fim["estado"] == "pronta", f"o download não terminou: {fim}")
    em_a = [p for p in s.pedidos[inicio:] if p["caminho"] == "/desvia"]
    em_b = [p for p in s.pedidos[inicio:] if p["dados"].get("desvio")]
    controle(len(em_a) == 2 and "SEGREDO-A" in em_a[1]["cabecalhos"].get("cookie", ""),
             f"o servidor certo não recebeu o cookie dele: {[p['cabecalhos'].get('cookie') for p in em_a]}")
    exigir(len(em_b) == 1, f"o segundo servidor recebeu {len(em_b)} pedidos")
    levou = em_b[0]["cabecalhos"].get("cookie", "")
    exigir("SEGREDO-A" not in levou and "passo=" not in levou, f"o segundo servidor recebeu: {levou}")
    controle("valor-B" in levou, f"o segundo servidor não recebeu nem o próprio cookie: {levou or 'nada'}")
    exigir(soma(fim["nome"]) == resumo(PEQUENO), "o arquivo veio diferente")
    return "cada servidor recebeu só o dele"
