//! O app inteiro sem janela: chama os comandos pela mesma porta que a interface usa, com a
//! configuração e as permissões de verdade.

use crate::{estado::Estado, montar};
use qoto_nucleo::sons::Tipo;
use serde_json::{Value, json};
use std::{fs, path::Path};
use tauri::{
    App, Manager, WebviewWindow,
    ipc::{CallbackFn, InvokeBody, InvokeResponseBody},
    test::{INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder},
    utils::config::AppDirectoriesOverride,
    webview::InvokeRequest,
};
use tauri_plugin_paginas::Arquivo;
use tempfile::TempDir;

const LOCAL: &str = "https://0123456789abcdef0123456789abcdef.local.qoto.invalid/index.html";
const DA_INTERFACE: &str = if cfg!(windows) {
    "http://tauri.localhost"
} else {
    "tauri://localhost"
};

struct Teste {
    app: App<MockRuntime>,
    janela: WebviewWindow<MockRuntime>,
    pasta: TempDir,
}

fn abrir_em(pasta: TempDir) -> Teste {
    let mut contexto = tauri::generate_context!();
    contexto.config_mut().app.app_directories_override =
        Some(AppDirectoriesOverride::Root(pasta.path().to_owned()));
    let mut app = montar(mock_builder())
        .build(contexto)
        .expect("o app não abriu");
    // Cria a janela do `tauri.conf.json`, como na abertura de verdade. O `run_return`, que o
    // substitui, só volta quando o app fecha.
    #[allow(deprecated)]
    app.run_iteration(|_, _| {});
    let janela = app.get_webview_window("main").expect("sem janela");
    Teste { app, janela, pasta }
}

fn abrir() -> Teste {
    abrir_em(tempfile::tempdir().unwrap())
}

impl Teste {
    fn responder_a(
        &self,
        origem: &str,
        comando: &str,
        dados: Value,
    ) -> Result<InvokeResponseBody, Value> {
        let pedido = InvokeRequest {
            cmd: comando.into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: origem.parse().unwrap(),
            body: InvokeBody::Json(dados),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        };
        get_ipc_response(&self.janela, pedido)
    }

    fn pedir_de(&self, origem: &str, comando: &str, dados: Value) -> Result<Value, Value> {
        self.responder_a(origem, comando, dados)
            .map(|r| r.deserialize().unwrap())
    }

    fn pedir(&self, comando: &str, dados: Value) -> Result<Value, Value> {
        self.pedir_de(DA_INTERFACE, comando, dados)
    }

    #[track_caller]
    fn ok(&self, comando: &str, dados: Value) -> Value {
        self.pedir(comando, dados)
            .unwrap_or_else(|e| panic!("{comando}: {e}"))
    }

    fn banco(&self) -> &Path {
        self.pasta.path()
    }
}

/// Um exemplo de cada comando, com dados que ele aceita.
fn exemplos() -> Vec<(&'static str, Value)> {
    let id = "0".repeat(32);
    vec![
        ("config_ler", json!({})),
        ("config_mudar", json!({})),
        ("funcoes_listar", json!({})),
        ("funcao_ligar", json!({ "id": "vibracao", "ligada": true })),
        ("pacote_aplicar", json!({ "pacote": "simples" })),
        ("funcoes_padrao", json!({})),
        ("destino", json!({ "texto": "gatos" })),
        ("favoritos_listar", json!({})),
        (
            "favorito_criar",
            json!({ "url": "https://a.com/", "titulo": "A" }),
        ),
        ("favorito_mudar", json!({ "id": 1, "titulo": "B" })),
        ("favorito_remover", json!({ "id": 1 })),
        (
            "historico_registrar",
            json!({ "url": "https://a.com/", "titulo": "A" }),
        ),
        (
            "historico_listar",
            json!({ "busca": "a", "antesDe": null, "limite": 5 }),
        ),
        ("historico_remover", json!({ "id": 1 })),
        ("historico_limpar", json!({})),
        ("baixas_registrar", baixa(false)),
        ("baixas_listar", json!({})),
        ("baixa_esquecer", json!({ "id": 7 })),
        ("abas_guardar", json!({ "abas": [] })),
        ("abas_ler", json!({})),
        ("html_escolher", json!({})),
        ("html_pendente", json!({})),
        ("recentes_listar", json!({})),
        ("recente_abrir", json!({ "id": id })),
        ("recente_remover", json!({ "id": id })),
        ("som_escolher", json!({ "tipo": "tema" })),
        ("som_ler", json!({ "tipo": "tema" })),
        ("sons_listar", json!({})),
        ("som_remover", json!({ "tipo": "tema" })),
        ("avisos_ler", json!({})),
    ]
}

/// O evento do plugin inteiro, com campos que o banco não usa.
fn baixa(anonima: bool) -> Value {
    json!({
        "tipo": "baixa", "id": 7, "aba": 3, "nome": "a.png", "url": "https://a.com/a.png",
        "recebido": 5, "total": -1, "estado": "andando", "anonima": anonima,
    })
}

#[test]
fn app_abre_com_a_configuracao_real() {
    let t = abrir();
    let config = &t.app.config().plugins.0["paginas"];
    assert_eq!(config["exigirProcessoSeparado"], true);
}

#[test]
fn todo_comando_responde_a_interface_e_a_mais_ninguem() {
    let t = abrir();
    let liberados = include_str!("../capabilities/interface.json");
    assert!(!liberados.contains("paginas:prova"));
    let liberados: Value = serde_json::from_str(liberados).unwrap();
    let exemplos = exemplos();
    // `paginas:default` e um `allow-` por comando, nada além.
    assert_eq!(
        liberados["permissions"].as_array().unwrap().len(),
        exemplos.len() + 1
    );

    for (comando, dados) in exemplos {
        // Desligada em todos os pacotes, e os exemplos de antes aplicaram um.
        if comando.starts_with("som") {
            let ligar = json!({ "id": "efeitos_sonoros", "ligada": true });
            t.ok("funcao_ligar", ligar);
        }
        if let Err(e) = t.pedir(comando, dados.clone()) {
            // Códigos esperados aqui: o Linux não abre páginas, aquele recente não existe, e no
            // Windows o seletor de arquivos precisa de uma janela de verdade, que o teste não tem.
            let escolhe = matches!(comando, "html_escolher" | "som_escolher");
            let sem_janela = cfg!(windows) && escolhe && e == "falha_interna";
            assert!(
                e == "sem_suporte" || e == "nao_encontrado" || sem_janela,
                "{comando}: {e}"
            );
        }
        for origem in [
            "https://exemplo.com/",
            LOCAL,
            "http://tauri.localhost.exemplo.com/",
        ] {
            let e = t
                .pedir_de(origem, comando, dados.clone())
                .expect_err(comando);
            assert!(
                e.as_str().unwrap().contains("not allowed"),
                "{comando} {origem}: {e}"
            );
        }
    }
}

#[test]
fn respostas_no_formato_do_contrato() {
    let t = abrir();
    let padrao = json!({
        "idioma": "sistema", "busca": "duckduckgo", "animacoes": "completas",
        "modo": "navegador", "tema": "sistema", "noite": { "de": 1140, "ate": 420 }, "estilo": "vidro", "vidro": "auto", "destaque": "padrao", "barra": "dividida", "organizacao": "classica",
        "sons": { "volume": 60, "abas": true, "menus": true, "botoes": true, "chaves": true, "tema": true },
        "primeiraVez": true,
    });
    assert_eq!(t.ok("config_ler", json!({})), padrao);
    let nova = t.ok(
        "config_mudar",
        json!({
            "idioma": "pt-BR", "busca": "google", "tema": "horario",
            "noite": { "de": 1260, "ate": 360 }, "destaque": "#00AAFF", "primeiraVez": false,
        }),
    );
    assert_eq!(
        nova,
        json!({
            "idioma": "pt-BR", "busca": "google", "animacoes": "completas",
            "modo": "navegador", "tema": "horario", "noite": { "de": 1260, "ate": 360 },
            "estilo": "vidro", "vidro": "auto", "destaque": "#00aaff", "barra": "dividida", "organizacao": "classica",
            "sons": { "volume": 60, "abas": true, "menus": true, "botoes": true, "chaves": true, "tema": true },
            "primeiraVez": false,
        })
    );
    assert_eq!(t.ok("config_ler", json!({})), nova);

    assert_eq!(
        t.ok("destino", json!({ "texto": "gatos" })),
        json!({ "tipo": "pesquisar", "url": "https://www.google.com/search?q=gatos" })
    );
    assert_eq!(
        t.ok("destino", json!({ "texto": "exemplo.com" })),
        json!({ "tipo": "abrir", "url": "https://exemplo.com/" })
    );
    assert_eq!(
        t.pedir("destino", json!({ "texto": "javascript:alert(1)" })),
        Err(json!("endereco_recusado"))
    );

    let funcoes = t.ok("funcoes_listar", json!({}));
    assert_eq!(
        funcoes[4],
        json!({
            "id": "anonima", "ligada": true, "disponivel": true, "depende": ["abas"],
            "pacotes": ["simples", "completo", "zen"],
        })
    );

    let f = t.ok(
        "favorito_criar",
        json!({ "url": "https://a.com/", "titulo": "A" }),
    );
    assert_eq!(f["url"], "https://a.com/");
    assert!(f["id"].is_i64() && f["criado"].as_i64().unwrap() > 1_700_000_000_000);
    assert_eq!(
        t.ok("favorito_remover", json!({ "id": f["id"] })),
        json!([])
    );

    t.ok("baixas_registrar", baixa(false));
    let mut b = t.ok("baixas_listar", json!({}));
    let quando = b[0].as_object_mut().unwrap().remove("quando");
    assert!(quando.unwrap().is_i64());
    assert_eq!(
        b,
        json!([{
            "id": 7, "nome": "a.png", "url": "https://a.com/a.png",
            "recebido": 5, "total": -1, "estado": "andando",
        }])
    );
    assert_eq!(t.ok("baixa_esquecer", json!({ "id": 7 })), json!({}));

    assert_eq!(
        t.ok(
            "abas_guardar",
            json!({ "abas": [{ "url": "https://a.com/", "titulo": "A", "ativa": true }] })
        ),
        json!([{ "url": "https://a.com/", "titulo": "A", "ativa": true }])
    );
}

#[test]
fn funcao_desligada_recusa_menos_para_apagar() {
    let casos: [(&str, &[&str], &[&str]); 6] = [
        (
            "favoritos",
            &["favoritos_listar", "favorito_criar", "favorito_mudar"],
            &["favorito_remover"],
        ),
        (
            "historico",
            &["historico_registrar", "historico_listar"],
            &["historico_remover", "historico_limpar"],
        ),
        (
            "downloads",
            &["baixas_registrar", "baixas_listar"],
            &["baixa_esquecer"],
        ),
        ("abas", &["abas_guardar", "abas_ler"], &[]),
        (
            "player_html",
            &[
                "html_escolher",
                "html_pendente",
                "recentes_listar",
                "recente_abrir",
            ],
            &["recente_remover"],
        ),
        (
            "efeitos_sonoros",
            &["som_escolher", "som_ler", "sons_listar"],
            &["som_remover"],
        ),
    ];
    let t = abrir();
    let exemplos = exemplos();
    let dados = |c: &str| exemplos.iter().find(|(n, _)| *n == c).unwrap().1.clone();
    for (funcao, recusam, apagam) in casos {
        t.ok("funcao_ligar", json!({ "id": funcao, "ligada": false }));
        for c in recusam {
            assert_eq!(t.pedir(c, dados(c)), Err(json!("funcao_desligada")), "{c}");
        }
        for c in apagam {
            t.ok(c, dados(c));
        }
        t.ok("funcao_ligar", json!({ "id": funcao, "ligada": true }));
        for c in recusam {
            assert_ne!(t.pedir(c, dados(c)), Err(json!("funcao_desligada")), "{c}");
        }
    }
}

/// Estes comandos são do plugin, que pergunta ao app. Passar da pergunta também dá erro: o Linux não
/// abre páginas, e no Windows a janela do teste é de mentira. O que importa é qual erro.
#[test]
fn plugin_recusa_anonima_e_suspensao_desligadas() {
    let t = abrir();
    let anonima = json!({ "url": "https://a.com/", "anonima": true });
    for (funcao, comando, dados) in [
        ("anonima", "plugin:paginas|abrir", anonima),
        (
            "suspender_abas",
            "plugin:paginas|suspender",
            json!({ "aba": 1 }),
        ),
    ] {
        t.ok("funcao_ligar", json!({ "id": funcao, "ligada": false }));
        let desligada = t.pedir(comando, dados.clone());
        assert_eq!(desligada, Err(json!("funcao_desligada")), "{funcao}");
        t.ok("funcao_ligar", json!({ "id": funcao, "ligada": true }));
        passou_da_pergunta(t.pedir(comando, dados));
    }
    t.ok("funcao_ligar", json!({ "id": "anonima", "ligada": false }));
    let comum = json!({ "url": "https://a.com/" });
    passou_da_pergunta(t.pedir("plugin:paginas|abrir", comum));
}

#[track_caller]
fn passou_da_pergunta(resposta: Result<Value, Value>) {
    if cfg!(windows) {
        assert_ne!(resposta, Err(json!("funcao_desligada")));
    } else {
        assert_eq!(resposta, Err(json!("sem_suporte")));
    }
}

#[test]
fn historico_desligado_guarda_o_que_ja_tinha() {
    let t = abrir();
    t.ok(
        "historico_registrar",
        json!({ "url": "https://antes.com/", "titulo": "" }),
    );
    t.ok(
        "funcao_ligar",
        json!({ "id": "historico", "ligada": false }),
    );
    let _ = t.pedir(
        "historico_registrar",
        json!({ "url": "https://depois.com/", "titulo": "" }),
    );
    t.ok("funcao_ligar", json!({ "id": "historico", "ligada": true }));
    let v = t.ok("historico_listar", json!({}));
    assert_eq!(
        (v.as_array().unwrap().len(), &v[0]["url"]),
        (1, &json!("https://antes.com/"))
    );
}

#[test]
fn anonima_e_local_nao_chegam_ao_disco() {
    let t = abrir();
    let marca = "https://segredo-anonimo.com/";
    t.ok(
        "historico_registrar",
        json!({ "url": marca, "titulo": marca, "anonima": true }),
    );
    t.ok(
        "historico_registrar",
        json!({ "url": LOCAL, "titulo": "meu arquivo" }),
    );
    let mut b = baixa(true);
    b["url"] = marca.into();
    t.ok("baixas_registrar", b);
    let abas = t.ok(
        "abas_guardar",
        json!({ "abas": [
            { "url": marca, "titulo": marca, "ativa": true, "anonima": true },
            { "url": LOCAL, "titulo": "meu arquivo", "ativa": false },
            { "url": "https://comum.com/", "titulo": "", "ativa": false },
        ] }),
    );
    assert_eq!(
        abas,
        json!([{ "url": "https://comum.com/", "titulo": "", "ativa": false }])
    );
    assert_eq!(t.ok("historico_listar", json!({})), json!([]));
    assert_eq!(t.ok("baixas_listar", json!({})), json!([]));

    let mut lidos = 0;
    for item in fs::read_dir(t.banco().join("dados")).unwrap() {
        let bytes = fs::read(item.unwrap().path()).unwrap();
        lidos += bytes.len();
        for proibido in ["segredo-anonimo", "local.qoto.invalid"] {
            assert!(
                !bytes
                    .windows(proibido.len())
                    .any(|j| j == proibido.as_bytes())
            );
        }
    }
    assert!(lidos > 0);
}

#[test]
fn banco_estragado_nao_impede_de_abrir_e_avisa_uma_vez() {
    let pasta = tempfile::tempdir().unwrap();
    fs::create_dir(pasta.path().join("dados")).unwrap();
    fs::write(pasta.path().join("dados/qoto.db"), "lixo".repeat(5000)).unwrap();
    let t = abrir_em(pasta);
    assert_eq!(t.ok("config_ler", json!({}))["primeiraVez"], true);
    assert_eq!(t.ok("avisos_ler", json!({})), json!(["banco_refeito"]));
    assert_eq!(t.ok("avisos_ler", json!({})), json!([]));
}

#[test]
fn sem_banco_a_barra_ainda_funciona() {
    let pasta = tempfile::tempdir().unwrap();
    // Uma pasta no lugar do arquivo: o banco não abre de jeito nenhum.
    fs::create_dir_all(pasta.path().join("dados/qoto.db")).unwrap();
    let t = abrir_em(pasta);
    assert_eq!(
        t.pedir("config_ler", json!({})),
        Err(json!("banco_indisponivel"))
    );
    assert_eq!(
        t.ok("destino", json!({ "texto": "gatos" })),
        json!({ "tipo": "pesquisar", "url": "https://duckduckgo.com/?q=gatos" })
    );
    // Quando o problema passa, o próximo comando já usa o banco.
    fs::remove_dir(t.banco().join("dados/qoto.db")).unwrap();
    assert_eq!(t.ok("config_ler", json!({}))["primeiraVez"], true);
}

#[test]
fn arquivo_importado_entra_nos_recentes_e_a_copia_some() {
    let t = abrir();
    let estado = Estado::de(t.app.handle()).unwrap();
    let copia = t.pasta.path().join("caches/recebidos/1");
    fs::create_dir_all(copia.parent().unwrap()).unwrap();
    fs::write(&copia, "<h1>oi</h1>").unwrap();
    let mut arquivo = Arquivo {
        caminho: copia.clone(),
        nome: "../Jogo.html".into(),
    };
    let (recente, inicio) = estado.importar(&arquivo).unwrap();
    assert!(!copia.exists());
    let salvo = estado.acervo.pasta(&recente.id).unwrap().join(inicio);
    assert_eq!(fs::read_to_string(&salvo).unwrap(), "<h1>oi</h1>");
    let lista = t.ok("recentes_listar", json!({}));
    assert_eq!(
        lista,
        json!([{ "id": recente.id, "nome": "../Jogo.html", "aberto": recente.aberto }])
    );

    // Se algum dia vier o arquivo original, e não uma cópia, ele não pode sumir.
    let fora = tempfile::tempdir().unwrap();
    arquivo.caminho = fora.path().join("original.html");
    fs::write(&arquivo.caminho, "x").unwrap();
    estado.importar(&arquivo).unwrap();
    assert!(arquivo.caminho.exists());

    let sobra = t.ok("recente_remover", json!({ "id": recente.id }));
    assert_eq!(sobra.as_array().unwrap().len(), 1);
    assert!(!salvo.exists());
}

#[test]
fn som_da_pessoa_chega_em_bytes_e_a_copia_some() {
    let t = abrir();
    t.ok(
        "funcao_ligar",
        json!({ "id": "efeitos_sonoros", "ligada": true }),
    );
    let mut mp3 = [vec![0xFF, 0xFB, 0x90, 0x00], vec![0; 413]].concat();
    mp3.extend(mp3.clone());
    let copia = t.pasta.path().join("caches/recebidos/2");
    fs::create_dir_all(copia.parent().unwrap()).unwrap();
    fs::write(&copia, &mp3).unwrap();
    let arquivo = Arquivo {
        caminho: copia.clone(),
        nome: "sino.mp3".into(),
    };
    let estado = Estado::de(t.app.handle()).unwrap();
    estado.trocar_som(Tipo::Tema, &arquivo).unwrap();
    assert!(!copia.exists());

    let lista = json!([{ "tipo": "tema", "nome": "sino.mp3" }]);
    assert_eq!(t.ok("sons_listar", json!({})), lista);
    let InvokeResponseBody::Raw(bytes) = t
        .responder_a(DA_INTERFACE, "som_ler", json!({ "tipo": "tema" }))
        .unwrap()
    else {
        panic!("a interface receberia texto, e não bytes");
    };
    assert_eq!(bytes, mp3);
    // Fora da lista, o texto nem chega ao comando.
    for ruim in ["abas", "../tema", ""] {
        assert!(t.pedir("som_ler", json!({ "tipo": ruim })).is_err());
    }

    // Recusado, o arquivo também não fica para trás, e o som de antes continua.
    fs::write(&copia, "isto não é um som").unwrap();
    assert!(estado.trocar_som(Tipo::Tema, &arquivo).is_err());
    assert!(!copia.exists());
    assert_eq!(t.ok("sons_listar", json!({})), lista);

    // A interface recusa o novo pela duração, e o de antes volta. Tirar tira os dois.
    for (como, sobra) in [
        (json!({ "tipo": "tema", "recusado": true }), lista),
        (json!({ "tipo": "tema" }), json!([])),
    ] {
        fs::write(&copia, &mp3).unwrap();
        let novo = Arquivo {
            caminho: copia.clone(),
            nome: "longo.mp3".into(),
        };
        estado.trocar_som(Tipo::Tema, &novo).unwrap();
        assert_eq!(t.ok("som_remover", como), sobra);
    }
}
