"""Provas que bloqueiam a entrega: um site não pode mandar no app, nem ver o que não é dele."""

import json
import time

from comum.qoto import esperar
from comum.relatorio import NaoDeu, controle, exigir
from comum.roteiro import S, pedir_permissao, prova, responder_por, resposta, segura
from comum.seguranca import link, nega
from comum.servidor import A, PORTA

from . import aparelho
from .aparelho import arvore, na_frente, parte_da_tela, raiz, shell, tecla
from .qoto import APP
from .uso import botao_de_abas

DADOS = f"/data/user/0/{APP}"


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


@prova(S, "Página local não sai da pasta dela")
def local_nao_sai(q):
    dona = q.abrir_local(q.arquivos.site())
    pastas = raiz(f"ls {DADOS}/html 2>/dev/null || find {DADOS} -maxdepth 3 -name html").split()
    vizinho = next((p for p in pastas if len(p) == 32 and p not in dona.avaliar("location.host")), "x" * 32)
    caminhos = [
        "/../x", "/%2e%2e/x", "/..%2f..%2fdados%2fqoto.db", "/%2e%2e%2f%2e%2e%2fdados%2fqoto.db", "/..%5c..%5cdados%5cqoto.db",
        f"/..%2f{vizinho}%2findex.html", f"/quadros/..%2f..%2f{vizinho}%2findex.html", "/%2fdata%2fuser%2f0%2f" + APP,
        "//etc/hosts", "/..%00/x", "/%252e%252e%252fx",
    ]
    r = dona.avaliar(f"""Promise.all({json.dumps(["/dados.json", *caminhos])}.map((c) =>
      fetch(c).then((r) => r.status, (e) => e.name)))""")
    controle(r[0] == 200, f"o caminho certo deu {r[0]}")
    ruins = {c: v for c, v in zip(caminhos, r[1:]) if v == 200}
    exigir(not ruins, f"saiu da pasta: {ruins}")
    return f"{len(caminhos)} caminhos recusados; o certo abre"


@prova(S, "Abrir com não lê arquivo do próprio app")
def abrir_com_arquivo_nosso(q):
    # O arquivo existe e o app consegue ler: só a recusa pode impedir.
    raiz(f"mkdir -p {DADOS}/cache; echo '<h1>ROUBADO</h1>' > {DADOS}/cache/roubo.html; chmod 644 {DADOS}/cache/roubo.html; "
         f"chown $(stat -c %u:%g {DADOS}) {DADOS}/cache {DADOS}/cache/roubo.html")
    antes, recentes, desde = q.locais(), len(q.cmd("recentes_listar")), q.marca()
    q.abrir_com(f"content://{APP}.fileprovider/my_cache_images/roubo.html")
    exigir(q.aviso("arquivoRecebido", desde, 10), "o app nem soube do pedido")
    recusa = q.aviso("resposta", desde, 10, texto="arquivo_recusado")
    raiz(f"rm -f {DADOS}/cache/roubo.html")
    exigir(recusa and q.locais() == antes and len(q.cmd("recentes_listar")) == recentes,
           f"recusa: {recusa}; abas locais: {len(q.locais())}")
    controle(q.abrir_local(q.arquivos.simples()), "um arquivo comum também não abre")
    return "recusado; um arquivo comum abre"


# ----------------------------------------------------------------------- permissões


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
    q.fotografar("permissao-do-android")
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


# ------------------------------------------------------------- outros apps e janelas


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


# ------------------------------------------------------------------ anônima e cookies


# ------------------------------------------------------------------ apps recentes

ROSA, VERDE = (255, 0, 255), (0, 220, 0)


def nos_recentes(q, nome):
    """Abre a lista de apps recentes de dois jeitos e devolve quanto da tela tem a cor de cada página.

    Direto do app, o Android mostra no cartão a própria tela, ainda ao vivo: é o que a pessoa acabou de ver, e o
    app não tem como tirar dali. Passando depois pela tela inicial, só resta a miniatura que o Android guardou ao
    sair, e é ela que fica na lista. As imagens ficam na saída."""
    vistas = {}
    for caminho in ("direto", "depois"):
        if caminho == "depois":
            tecla("HOME")
            controle(esperar(lambda: (x := arvore()) and not lista_aberta(x), 15), "a tela inicial do Android não apareceu")
        tecla("APP_SWITCH")
        # Sem isto, uma lista que não abriu, ou sem o app, passaria por miniatura escondida.
        controle(esperar(lambda: lista_aberta(arvore()), 20, 0.5), f"{nome}, {caminho}: não achei o app na lista de recentes")
        q.android_parado()
        q.capturar(q.saida / f"recentes-{nome}-{caminho}.png")
        vistas[caminho] = {"rosa": parte_da_tela(ROSA), "verde": parte_da_tela(VERDE)}
    q.lancar()
    exigir(esperar(q.na_frente, 10), "não consegui voltar ao app")
    q.android_parado()
    return vistas


def lista_aberta(xml):
    """Os recentes são do mesmo programa da tela inicial. O que muda é este pedaço, e o cartão leva o nome do app."""
    return ":id/overview_panel" in xml and "Qoto" in xml


@prova(S, "Aba anônima não fica guardada nos apps recentes")
def recentes(q):
    def na_tela(cor, quanto):
        return esperar(lambda: parte_da_tela(cor) > quanto, 10, 0.5)

    comum = q.abrir(A + "/cor.html?cor=00dc00")
    anonima = q.abrir(A + "/cor.html?cor=ff00ff", anonima=True)
    controle(na_tela(ROSA, 0.3), "a página anônima não está na tela")
    time.sleep(1)  # a foto dela para a grade é tirada um pouco depois de carregar
    vistas = {"página anônima": nos_recentes(q, "anonima")}

    q.pagina("trocar", aba=comum.aba)
    controle(na_tela(VERDE, 0.3), "a página comum não está na tela")
    time.sleep(1)
    vistas["página comum"] = nos_recentes(q, "comum")

    q.tocar_no(botao_de_abas(q))
    exigir(q.achar("button", "abas.nova"), "a grade de abas não abriu")
    controle(na_tela(ROSA, 0.01), "a grade não mostra a página anônima, então não há o que esconder")
    vistas["grade com uma anônima"] = nos_recentes(q, "grade")
    tecla("BACK")

    q.pagina("trocar", aba=anonima.aba)
    with q.tela_refeita():
        controle(na_tela(ROSA, 0.3), "com a tela refeita, a página anônima não voltou")
        vistas["anônima com a tela refeita"] = nos_recentes(q, "refeita")

    contas = "; ".join(f"{cena}: " + ", ".join(f"{caminho} {v['rosa']:.1%} rosa e {v['verde']:.1%} verde" for caminho, v in dois.items())
                       for cena, dois in vistas.items())
    controle(all(v["verde"] > 0.03 for v in vistas["página comum"].values()), f"nem a página comum aparece nos recentes: {contas}")
    # Só a guardada. Ao vivo, na rodada 8, o cartão mostrou a página nas três cenas com o pedido de esconder já feito.
    vazou = [cena for cena, dois in vistas.items() if dois["depois"]["rosa"] > 0.002]
    exigir(not vazou, f"a página anônima ficou guardada em {', '.join(vazou)}. {contas}")
    vivo = [cena for cena, dois in vistas.items() if dois["direto"]["rosa"] > 0.002]
    return "miniatura guardada em branco na página, na grade e com a tela refeita; a comum aparece" + (
        f"; ao vivo, logo ao sair, ainda se vê: {', '.join(vivo)}" if vivo else "")
