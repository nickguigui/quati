"""Android com o motor antigo: sites e interface dividiriam o processo, então nenhum site abre."""

from comum.quati import esperar
from comum.relatorio import controle, exigir
from comum.roteiro import prova
from comum.servidor import A

from . import aparelho
from .aparelho import na_frente, travadas
from .quati import APP

M = "android-14"


@prova(M, "O app abre e se reconhece sem proteção")
def reconhece(q):
    i = q.pagina("informacoes")
    controle(i["perfilSeparado"] is False, f"este motor tem perfis separados, e a prova é para o que não tem: {i['motor']}")
    exigir(q.achar("button", "barra.menu"), "a tela inicial não apareceu")
    q.fotografar("inicio")
    return f"motor {i['motor']}, {i['sistema']}"


@prova(M, "Motor antigo recusa abrir sites")
def recusa(q):
    s = q.servidor_de_provas
    inicio = len(s.pedidos)
    vistos = {
        "comum": q.recusa("plugin:paginas|abrir", url=A + "/nada.html"),
        "anônima": q.recusa("plugin:paginas|abrir", url=A + "/nada.html", anonima=True),
        "segundo plano": q.recusa("plugin:paginas|abrir", url=A + "/nada.html", fundo=True),
    }
    desde = q.marca()
    q.abrir_com(q.arquivos.simples())
    arquivo = q.aviso("resposta", desde, 15, lambda a: a["texto"].startswith(("motor_", "arquivo_")))
    vistos["arquivo da pessoa"] = arquivo and arquivo["texto"]
    exigir(set(vistos.values()) == {"motor_antigo"}, str(vistos))
    exigir(len(s.pedidos) == inicio, f"o site foi procurado mesmo assim: {s.pedidos[inicio:]}")
    exigir(not [a for a in q._alvos() if a["url"].startswith(A)], "há uma página de site aberta")
    return ", ".join(vistos) + ": recusados antes de sair do aparelho"


@prova(M, "A tela explica o motor antigo")
def explica(q):
    q.reabrir()  # o aviso do arquivo recusado também tem um botão Fechar
    q.digitar_endereco(A + "/nada.html")
    exigir(q.achar("heading", "motor.titulo"), "digitar um endereço não explicou nada")
    q.fotografar("motor-antigo")
    codigo = None
    desde = q.marca()
    q.tocar("button", "motor.atualizar")
    if not esperar(lambda: not na_frente().startswith(APP), 8):
        codigo = q.aviso("resposta", desde, 2, texto="sem_suporte")
        exigir(codigo, "o botão de atualizar não fez nada")
    onde = na_frente().split("/")[0]
    q.lancar()
    exigir(esperar(lambda: na_frente().startswith(APP), 10), "não consegui voltar ao app")
    if q.ha("heading", "motor.titulo"):
        q.tocar("button", "geral.fechar")
    exigir(esperar(lambda: not q.ha("heading", "motor.titulo"), 6), "a explicação não fecha")
    exigir(q.achar("button", "barra.menu"), "a tela inicial não voltou")
    return "sem loja neste emulador, e o app diz isso" if codigo else f"explica, e Atualizar abre {onde}"


@prova(M, "Funções e ajustes funcionam sem sites")
def resto(q):
    q.menu("funcoes.titulo")
    exigir(q.achar("switch", "f.favoritos.nome"), "a tela Funções não abriu")
    aparelho.tecla("BACK")
    exigir(esperar(lambda: not q.ha("heading", "funcoes.titulo"), 6), "Voltar não fechou a tela")
    q.menu("ajustes.titulo")
    exigir(q.achar("heading", "ajustes.titulo"), "a tela Ajustes não abriu")
    aparelho.tecla("BACK")
    exigir(q.processo() and not travadas(APP), "o app fechou ou travou")
    return "abrem e fecham"
