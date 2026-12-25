//! Windows: cada site é um WebView2 filho, criado pelo wry e desconhecido pelo Tauri.
//!
//! O `add_child` do Tauri não serve: ele coloca `__TAURI_INTERNALS__` em toda página.

use crate::{Erro, Locais, Resultado, endereco};
use base64::{Engine, prelude::BASE64_STANDARD};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::{
    borrow::Cow,
    cell::RefCell,
    collections::BTreeMap,
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::{
    AppHandle, Manager, Runtime, WebviewWindow, WindowEvent, async_runtime, ipc::Channel,
    plugin::PluginApi,
};
use webview2_com::{
    CapturePreviewCompletedHandler,
    Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG,
};
use windows::Win32::{
    Foundation::HGLOBAL,
    System::Com::{
        IStream, STATFLAG_NONAME, STATSTG, STREAM_SEEK_SET,
        StructuredStorage::CreateStreamOnHGlobal,
    },
    UI::{
        Input::KeyboardAndMouse::{
            INPUT, INPUT_0, INPUT_MOUSE, MOUSE_EVENT_FLAGS, MOUSEEVENTF_LEFTDOWN,
            MOUSEEVENTF_LEFTUP, MOUSEINPUT, SendInput,
        },
        WindowsAndMessaging::SetCursorPos,
    },
};
use wry::{
    NewWindowResponse, PageLoadEvent, Rect, WebContext, WebView, WebViewBuilder, WebViewExtWindows,
    dpi::{LogicalPosition, LogicalSize},
    http::Response,
};

const PROTOCOLO: &str = "prova";
const BASE_LOCAL: &str = "http://prova.localhost/";

type Aviso = Arc<Mutex<Option<Channel<Value>>>>;
type Resposta = async_runtime::Sender<Resultado<Value>>;

pub struct Paginas<R: Runtime> {
    app: AppHandle<R>,
    aviso: Aviso,
    locais: Locais,
    dados: PathBuf,
}

/// Os WebViews só podem ser usados no fio da janela, então moram nele.
#[derive(Default)]
struct Palco {
    abas: BTreeMap<u32, WebView>,
    ativa: u32,
    ultima: u32,
    cima: f64,
    baixo: f64,
    contexto: Option<WebContext>,
    sobreposto: Option<WebView>,
    limpar_ao_abrir: bool,
}

thread_local! {
    static PALCO: RefCell<Palco> = RefCell::default();
}

/// Nunca crie um WebView aqui dentro: a criação processa mensagens da janela, que podem
/// chegar de novo a esta função.
fn palco<T>(f: impl FnOnce(&mut Palco) -> T) -> T {
    PALCO.with_borrow_mut(f)
}

fn interno(e: impl std::fmt::Display) -> Erro {
    Erro::Interno(e.to_string())
}

fn avisar(aviso: &Aviso, dados: Value) {
    if let Some(canal) = aviso.lock().ok().and_then(|c| c.clone()) {
        let _ = canal.send(dados);
    }
}

impl<R: Runtime> Paginas<R> {
    pub fn novo<C: DeserializeOwned>(
        app: &AppHandle<R>,
        _api: PluginApi<R, C>,
        locais: Locais,
    ) -> Resultado<Self> {
        Ok(Self {
            app: app.clone(),
            aviso: Aviso::default(),
            locais,
            // Pasta separada da interface: outro perfil e outro conjunto de processos.
            dados: app
                .path()
                .app_local_data_dir()
                .map_err(interno)?
                .join("sites"),
        })
    }

    fn janela(&self) -> Resultado<WebviewWindow<R>> {
        self.app
            .get_webview_window("main")
            .ok_or_else(|| interno("sem janela"))
    }

    pub async fn ouvir(&self, canal: Channel<Value>) -> Resultado<Value> {
        let primeira = self.aviso.lock().map_err(interno)?.replace(canal).is_none();
        if primeira {
            let janela = self.janela()?;
            let outra = janela.clone();
            janela.on_window_event(move |e| {
                if let WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } = e {
                    // Se o palco estiver ocupado, quem o ocupa reposiciona ao terminar.
                    PALCO.with(|p| {
                        if let Ok(p) = p.try_borrow() {
                            p.reposicionar(&outra);
                        }
                    });
                }
            });
        }
        self.executar("margens", json!({})).await
    }

    pub async fn executar(&self, comando: &str, dados: Value) -> Resultado<Value> {
        let (tx, mut rx) = async_runtime::channel(1);
        let tarefa = Tarefa {
            app: self.app.clone(),
            janela: self.janela()?,
            aviso: self.aviso.clone(),
            locais: self.locais,
            pasta: self.dados.clone(),
        };
        let comando = comando.to_owned();
        self.app
            .run_on_main_thread(move || {
                if let Some(r) = tarefa.fazer(&comando, &dados, &tx).transpose() {
                    let _ = tx.try_send(r);
                }
            })
            .map_err(interno)?;
        rx.recv()
            .await
            .unwrap_or_else(|| Err(interno("sem resposta")))
    }
}

impl Palco {
    fn area<R: Runtime>(&self, janela: &WebviewWindow<R>) -> Rect {
        let escala = janela.scale_factor().unwrap_or(1.0);
        let t = janela
            .inner_size()
            .unwrap_or_default()
            .to_logical::<f64>(escala);
        Rect {
            position: LogicalPosition::new(0.0, self.cima).into(),
            size: LogicalSize::new(t.width, (t.height - self.cima - self.baixo).max(0.0)).into(),
        }
    }

    fn reposicionar<R: Runtime>(&self, janela: &WebviewWindow<R>) {
        let area = self.area(janela);
        for web in self.abas.values() {
            let _ = web.set_bounds(area);
        }
    }

    fn ativar(&mut self, id: u32) {
        self.ativa = id;
        for (outro, web) in &self.abas {
            let _ = web.set_visible(*outro == id);
        }
    }

    fn aba(&self, dados: &Value) -> Resultado<&WebView> {
        self.abas.get(&numero(dados)).ok_or(Erro::AbaInexistente)
    }

    fn resumo(&self) -> Value {
        json!({ "tipo": "abas", "ativa": self.ativa, "lista": self.abas.keys().collect::<Vec<_>>() })
    }
}

fn numero(dados: &Value) -> u32 {
    dados["aba"].as_u64().unwrap_or(0) as u32
}

struct Tarefa<R: Runtime> {
    app: AppHandle<R>,
    janela: WebviewWindow<R>,
    aviso: Aviso,
    locais: Locais,
    pasta: PathBuf,
}

impl<R: Runtime> Tarefa<R> {
    /// `Ok(None)` quer dizer que a resposta chega depois, pelo `tx`.
    fn fazer(&self, comando: &str, dados: &Value, tx: &Resposta) -> Resultado<Option<Value>> {
        let nada = Ok(Some(json!({})));
        match comando {
            "abrir" => {
                let id = self.criar(dados["url"].as_str().unwrap_or_default())?;
                Ok(Some(json!({ "aba": id })))
            }
            "trocar" => {
                let resumo = palco(|p| {
                    let id = numero(dados);
                    if id != 0 && !p.abas.contains_key(&id) {
                        return Err(Erro::AbaInexistente);
                    }
                    p.ativar(id);
                    Ok(p.resumo())
                })?;
                avisar(&self.aviso, resumo);
                nada
            }
            "fechar" => {
                let (velha, resumo) = palco(|p| {
                    let velha = p.abas.remove(&numero(dados));
                    let nova = match p.abas.contains_key(&p.ativa) {
                        true => p.ativa,
                        false => p.abas.keys().last().copied().unwrap_or(0),
                    };
                    p.ativar(nova);
                    (velha, p.resumo())
                });
                drop(velha);
                avisar(&self.aviso, resumo);
                nada
            }
            "navegar" => {
                let url = dados["url"].as_str().unwrap_or_default();
                palco(|p| p.aba(dados)?.load_url(url).map_err(interno))?;
                nada
            }
            "voltar" => {
                let voltou = palco(|p| {
                    let web = p.aba(dados)?.webview();
                    let mut pode = Default::default();
                    unsafe {
                        web.CanGoBack(&mut pode).map_err(interno)?;
                        if pode.as_bool() {
                            web.GoBack().map_err(interno)?;
                        }
                    }
                    Resultado::Ok(pode.as_bool())
                })?;
                Ok(Some(json!({ "voltou": voltou })))
            }
            "recarregar" => {
                palco(|p| p.aba(dados)?.reload().map_err(interno))?;
                nada
            }
            "layout" => {
                palco(|p| {
                    p.cima = dados["cima"].as_f64().unwrap_or(0.0);
                    p.baixo = dados["baixo"].as_f64().unwrap_or(0.0);
                    p.reposicionar(&self.janela);
                });
                nada
            }
            // No Windows o site fica por cima; quem divide o clique é o próprio sistema.
            "areas" | "girar" | "quadrosIniciar" | "quadrosParar" => nada,
            "margens" => Ok(Some(
                json!({ "cima": 0, "baixo": 0, "esquerda": 0, "direita": 0, "teclado": 0 }),
            )),
            "informacoes" => Ok(Some(self.informacoes())),
            // A memória dos processos do WebView2 é medida de fora, pelo GitHub.
            "memoria" => Ok(Some(
                json!({ "abas": palco(|p| p.abas.len()), "appMB": null }),
            )),
            "limparDados" => {
                palco(|p| match p.abas.values().next() {
                    Some(web) => web.clear_all_browsing_data().map_err(interno),
                    None => {
                        p.limpar_ao_abrir = true;
                        Ok(())
                    }
                })?;
                nada
            }
            "sair" => {
                self.janela.minimize().map_err(interno)?;
                nada
            }
            "menuAbrir" => self.menu(dados, tx),
            "menuFechar" => {
                let velho = palco(|p| {
                    p.ativar(p.ativa);
                    p.sobreposto.take()
                });
                drop(velho);
                nada
            }
            "avaliar" => {
                let tx = tx.clone();
                palco(|p| {
                    p.aba(dados)?
                        .evaluate_script_with_callback(
                            dados["js"].as_str().unwrap_or_default(),
                            move |r| {
                                let _ = tx.try_send(Ok(json!({ "valor": r })));
                            },
                        )
                        .map_err(interno)
                })?;
                Ok(None)
            }
            "tocar" => {
                self.clicar(dados)?;
                nada
            }
            "derrubar" => {
                palco(|p| p.aba(dados)?.load_url("edge://crash").map_err(interno))?;
                nada
            }
            "registrar" => {
                registrar(dados["texto"].as_str().unwrap_or_default());
                nada
            }
            _ => Err(Erro::SemSuporte),
        }
    }

    fn criar(&self, url: &str) -> Resultado<u32> {
        let (id, area, contexto) = palco(|p| {
            p.ultima += 1;
            (p.ultima, p.area(&self.janela), p.contexto.take())
        });
        let mut contexto = contexto.unwrap_or_else(|| WebContext::new(Some(self.pasta.clone())));

        let locais = self.locais;
        let aviso = self.aviso.clone();
        let outra = self.copia();
        let pai = self.janela.clone();

        // Sem `with_ipc_handler` e sem script de início: o site não recebe nada do app.
        let criado = WebViewBuilder::new_with_web_context(&mut contexto)
            .with_bounds(area)
            .with_custom_protocol(PROTOCOLO.into(), move |_, pedido| {
                let caminho = pedido.uri().path().trim_start_matches('/');
                let (codigo, corpo) = match locais(caminho) {
                    Some(b) => (200, Cow::Borrowed(b)),
                    None => (404, Cow::Borrowed(&b""[..])),
                };
                Response::builder()
                    .status(codigo)
                    .header("Content-Type", tipo(caminho))
                    .body(corpo)
                    .unwrap_or_default()
            })
            .with_navigation_handler(|url| {
                url == "about:blank"
                    || url.starts_with("edge://crash")
                    || endereco::conferir(&url).is_ok()
            })
            .with_new_window_req_handler(move |url, _| {
                // A página nova nasce como aba, com as mesmas travas, e nunca como janela solta.
                if endereco::conferir(&url).is_ok() {
                    let t = outra.copia();
                    let _ = outra.app.run_on_main_thread(move || {
                        let _ = t.criar(&url);
                    });
                }
                NewWindowResponse::Deny
            })
            .with_download_started_handler(|_, _| false)
            .with_on_page_load_handler(move |evento, url| {
                if let PageLoadEvent::Finished = evento {
                    avisar(&aviso, json!({ "tipo": "pagina", "aba": id, "url": url }));
                }
            })
            .build_as_child(&pai);

        palco(|p| p.contexto = Some(contexto));
        let web = criado.map_err(interno)?;
        trancar(&web)?;

        let resumo = palco(|p| {
            if std::mem::take(&mut p.limpar_ao_abrir) {
                let _ = web.clear_all_browsing_data();
            }
            // Só navega depois de trancado.
            let r = web.load_url(url).map_err(interno);
            p.abas.insert(id, web);
            p.ativar(id);
            p.reposicionar(&self.janela);
            r.map(|()| p.resumo())
        })?;
        avisar(&self.aviso, resumo);
        Ok(id)
    }

    fn copia(&self) -> Self {
        Self {
            app: self.app.clone(),
            janela: self.janela.clone(),
            aviso: self.aviso.clone(),
            locais: self.locais,
            pasta: self.pasta.clone(),
        }
    }

    fn menu(&self, dados: &Value, tx: &Resposta) -> Resultado<Option<Value>> {
        match dados["tecnica"].as_str().unwrap_or_default() {
            "foto" => {
                let Some(web) = palco(|p| p.abas.get(&p.ativa).map(|w| w.webview())) else {
                    return Ok(Some(json!({})));
                };
                let tx = tx.clone();
                unsafe {
                    let destino =
                        CreateStreamOnHGlobal(HGLOBAL::default(), true).map_err(interno)?;
                    let origem = destino.clone();
                    let pronto = CapturePreviewCompletedHandler::create(Box::new(move |r| {
                        let foto = r.and_then(|()| ler(&origem)).map_err(interno);
                        let _ = tx.try_send(foto.map(|b| {
                            json!({ "foto": format!("data:image/jpeg;base64,{}", BASE64_STANDARD.encode(b)) })
                        }));
                        Ok(())
                    }));
                    web.CapturePreview(
                        COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG,
                        &destino,
                        &pronto,
                    )
                    .map_err(interno)?;
                }
                Ok(None)
            }
            "foto-pronta" => {
                palco(|p| {
                    if let Some(w) = p.abas.get(&p.ativa) {
                        let _ = w.set_visible(false);
                    }
                });
                Ok(Some(json!({})))
            }
            "transparente" => {
                let r: Vec<f64> = dados["retangulo"]
                    .as_array()
                    .map(|v| v.iter().filter_map(Value::as_f64).collect())
                    .unwrap_or_default();
                let [x, y, l, h] = r[..] else {
                    return Err(interno("retangulo"));
                };
                let aviso = self.aviso.clone();
                let mut contexto = WebContext::new(Some(self.pasta.with_file_name("menu")));
                // Este WebView é parte da interface: só mostra o menu e nunca abre endereço.
                let menu = WebViewBuilder::new_with_web_context(&mut contexto)
                    .with_transparent(true)
                    .with_bounds(Rect {
                        position: LogicalPosition::new(x, y).into(),
                        size: LogicalSize::new(l, h).into(),
                    })
                    .with_navigation_handler(|url| {
                        url.starts_with("about:") || url.starts_with("data:")
                    })
                    .with_ipc_handler(move |m| {
                        if let Ok(item) = m.body().parse::<u32>() {
                            avisar(&aviso, json!({ "tipo": "menu", "item": item }));
                        }
                    })
                    .with_html(include_str!("menu-windows.html"))
                    .build_as_child(&self.janela)
                    .map_err(interno)?;
                let velho = palco(|p| p.sobreposto.replace(menu));
                drop(velho);
                Ok(Some(json!({})))
            }
            _ => Err(Erro::SemSuporte),
        }
    }

    fn informacoes(&self) -> Value {
        let _ = self.janela.with_webview(|w| unsafe {
            if let Ok(web) = w.controller().CoreWebView2() {
                let mut pid = 0;
                let _ = web.BrowserProcessId(&mut pid);
                PROCESSO_DA_TELA.set(pid);
            }
        });
        let da_tela = PROCESSO_DA_TELA.get();
        let dos_sites: Vec<u32> = palco(|p| {
            p.abas
                .values()
                .map(|w| {
                    let mut pid = 0;
                    let _ = unsafe { w.webview().BrowserProcessId(&mut pid) };
                    pid
                })
                .collect()
        });
        let interface =
            (da_tela != 0 && !dos_sites.is_empty()).then(|| dos_sites.contains(&da_tela));
        json!({
            "sistema": format!("Windows {}", std::env::var("OS").unwrap_or_default()),
            "aparelho": "Computador",
            "processador": std::env::consts::ARCH,
            "motor": wry::webview_version().unwrap_or_default(),
            "hertz": 60,
            "local": BASE_LOCAL,
            "perfilSeparado": true,
            "mesmoProcesso": { "interface": interface },
            "auto": std::env::var_os("QUATI_PROVA_AUTO").is_some(),
        })
    }

    /// Clique de verdade, entregue pelo sistema na posição da tela.
    fn clicar(&self, dados: &Value) -> Resultado<()> {
        let escala = self.janela.scale_factor().map_err(interno)?;
        let canto = self.janela.inner_position().map_err(interno)?;
        let onde = |c: &str, base: i32| base + (dados[c].as_f64().unwrap_or(0.0) * escala) as i32;
        let evento = |acao: MOUSE_EVENT_FLAGS| INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dwFlags: acao,
                    ..Default::default()
                },
            },
        };
        let _ = self.janela.set_focus();
        unsafe {
            SetCursorPos(onde("x", canto.x), onde("y", canto.y)).map_err(interno)?;
            SendInput(
                &[evento(MOUSEEVENTF_LEFTDOWN), evento(MOUSEEVENTF_LEFTUP)],
                size_of::<INPUT>() as i32,
            );
        }
        Ok(())
    }
}

thread_local! {
    static PROCESSO_DA_TELA: std::cell::Cell<u32> = const { std::cell::Cell::new(0) };
}

/// Desliga os dois caminhos que o WebView2 oferece para a página falar com o programa.
fn trancar(web: &WebView) -> Resultado<()> {
    unsafe {
        let s = web.webview().Settings().map_err(interno)?;
        s.SetIsWebMessageEnabled(false).map_err(interno)?;
        s.SetAreHostObjectsAllowed(false).map_err(interno)
    }
}

unsafe fn ler(origem: &IStream) -> windows::core::Result<Vec<u8>> {
    unsafe {
        let mut dados = STATSTG::default();
        origem.Stat(&mut dados, STATFLAG_NONAME)?;
        let mut bytes = vec![0u8; dados.cbSize as usize];
        origem.Seek(0, STREAM_SEEK_SET, None)?;
        let mut lidos = 0;
        origem
            .Read(
                bytes.as_mut_ptr().cast(),
                bytes.len() as u32,
                Some(&mut lidos),
            )
            .ok()?;
        bytes.truncate(lidos as usize);
        Ok(bytes)
    }
}

fn tipo(caminho: &str) -> &'static str {
    match caminho.rsplit('.').next() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("webm") => "video/webm",
        _ => "application/octet-stream",
    }
}

/// O GitHub acompanha as provas por este arquivo.
fn registrar(texto: &str) {
    use std::io::Write;
    let Some(caminho) = std::env::var_os("QUATI_PROVA_LOG") else {
        return;
    };
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(caminho)
    {
        let _ = writeln!(f, "{texto}");
    }
}
