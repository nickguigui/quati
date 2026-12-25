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
    fs, io,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{
    AppHandle, Manager, Runtime, WebviewWindow, WindowEvent, async_runtime, ipc::Channel,
    plugin::PluginApi,
};
use webview2_com::{
    CapturePreviewCompletedHandler, ClearBrowsingDataCompletedHandler,
    LaunchingExternalUriSchemeEventHandler,
    Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG,
        COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED, ICoreWebView2, ICoreWebView2_13,
        ICoreWebView2_18, ICoreWebView2Profile2,
    },
    NewWindowRequestedEventHandler, ProcessFailedEventHandler, SourceChangedEventHandler,
    WindowCloseRequestedEventHandler, take_pwstr,
};
use windows::{
    Win32::{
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
    },
    core::{BOOL, Interface, PWSTR},
};
use wry::{
    PageLoadEvent, Rect, WebContext, WebView, WebViewBuilder, WebViewExtWindows,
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

struct Aba {
    web: WebView,
    /// Processo do navegador. Guardado porque, depois de uma queda, não dá mais para perguntar.
    processo: u32,
}

/// Os WebViews só podem ser usados no fio da janela, então moram nele.
#[derive(Default)]
struct Palco {
    abas: BTreeMap<u32, Aba>,
    ativa: u32,
    ultima: u32,
    cima: f64,
    baixo: f64,
    sobreposto: Option<WebView>,
    /// Limpezas de dados em andamento: o WebView que limpa e quem espera a resposta.
    limpezas: BTreeMap<u32, (WebView, Resposta)>,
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

/// O WebView2 segura os arquivos até o processo dele terminar, um pouco depois de a última aba
/// fechar. Por isso insiste, e só dá certo quando não sobra ninguém para gravar de volta.
fn apagar_pasta(pasta: &Path) -> io::Result<()> {
    let limite = Instant::now() + Duration::from_secs(15);
    loop {
        match fs::remove_dir_all(pasta) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(e) if Instant::now() > limite => return Err(e),
            // Mesmo quando dá certo, confere na volta seguinte se a pasta não reapareceu.
            _ => std::thread::sleep(Duration::from_millis(200)),
        }
    }
}

fn avisar(aviso: &Aviso, dados: Value) {
    if let Some(canal) = aviso.lock().ok().and_then(|c| c.clone()) {
        let _ = canal.send(dados);
    }
}

fn pagina(id: u32, url: &str) -> Value {
    json!({ "tipo": "pagina", "aba": id, "url": url })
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
        for aba in self.abas.values() {
            let _ = aba.web.set_bounds(area);
        }
    }

    fn ativar(&mut self, id: u32) {
        self.ativa = id;
        for (outro, aba) in &self.abas {
            let _ = aba.web.set_visible(*outro == id);
        }
    }

    /// Serve para abas e limpezas, e nunca se repete.
    fn novo_id(&mut self) -> u32 {
        self.ultima += 1;
        self.ultima
    }

    fn aba(&self, dados: &Value) -> Resultado<&WebView> {
        let aba = self.abas.get(&numero(dados));
        aba.map(|a| &a.web).ok_or(Erro::AbaInexistente)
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
                palco(|p| {
                    let id = numero(dados);
                    if id != 0 && !p.abas.contains_key(&id) {
                        return Err(Erro::AbaInexistente);
                    }
                    p.ativar(id);
                    Ok(())
                })?;
                self.avisar_abas(None);
                nada
            }
            "fechar" => {
                self.fechar(&[numero(dados)]);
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
                self.limpar(tx)?;
                Ok(None)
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
        let (id, area) = palco(|p| (p.novo_id(), p.area(&self.janela)));
        let locais = self.locais;
        let aviso = self.aviso.clone();

        // Sem `with_ipc_handler` e sem script de início: o site não recebe nada do app.
        // Sem `with_new_window_req_handler`, o wry recusa toda janela nova; `ouvir_eventos`
        // abre a aba.
        let web = self.construir(self.pasta.clone(), |b| {
            b.with_bounds(area)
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
                .with_navigation_handler(|url| pode_navegar(&url))
                .with_download_started_handler(|_, _| false)
                .with_on_page_load_handler(move |evento, url| {
                    if let PageLoadEvent::Finished = evento {
                        avisar(&aviso, pagina(id, &url));
                    }
                })
        })?;
        trancar(&web)?;
        let nucleo = web.webview();
        let mut processo = 0;
        unsafe { nucleo.BrowserProcessId(&mut processo) }.map_err(interno)?;
        self.ouvir_eventos(id, &nucleo).map_err(interno)?;
        self.ouvir_queda(id, &nucleo).map_err(interno)?;

        // Só navega depois de trancado.
        web.load_url(url).map_err(interno)?;
        palco(|p| {
            p.abas.insert(id, Aba { web, processo });
            p.ativar(id);
            p.reposicionar(&self.janela);
        });
        self.avisar_abas(Some(url));
        Ok(id)
    }

    fn construir(
        &self,
        pasta: PathBuf,
        montar: impl FnOnce(WebViewBuilder<'_>) -> WebViewBuilder<'_>,
    ) -> Resultado<WebView> {
        let mut contexto = WebContext::new(Some(pasta));
        montar(WebViewBuilder::new_with_web_context(&mut contexto))
            .build_as_child(&self.janela)
            .map_err(interno)
    }

    /// Os eventos chegam no meio de outras chamadas, até com o `PALCO` emprestado. Aqui dentro
    /// só vale avisar a interface ou marcar trabalho com `depois`.
    fn ouvir_eventos(&self, id: u32, web: &ICoreWebView2) -> windows::core::Result<()> {
        let mut ficha = 0;
        let aviso = self.aviso.clone();
        let mudou = SourceChangedEventHandler::create(Box::new(move |web, _| {
            if let Some(web) = web {
                let mut url = PWSTR::null();
                unsafe { web.Source(&mut url)? };
                avisar(&aviso, pagina(id, &take_pwstr(url)));
            }
            Ok(())
        }));
        let tarefa = self.copia();
        let janela_nova = NewWindowRequestedEventHandler::create(Box::new(move |_, pedido| {
            let Some(pedido) = pedido else { return Ok(()) };
            let (mut clicou, mut url) = (BOOL::default(), PWSTR::null());
            unsafe {
                // Tratado e sem janela para mostrar: a página nunca ganha uma janela solta.
                pedido.SetHandled(true)?;
                pedido.IsUserInitiated(&mut clicou)?;
                pedido.Uri(&mut url)?;
            }
            let url = endereco::conferir(&take_pwstr(url));
            if let (true, Ok(url)) = (clicou.as_bool(), url) {
                tarefa.depois(move |t| {
                    let _ = t.criar(url.as_str());
                });
            }
            Ok(())
        }));
        let tarefa = self.copia();
        // O wry também ouve este evento e destrói a janela filha. Falta tirar a aba da lista.
        let fechou = WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
            tarefa.depois(move |t| {
                t.fechar(&[id]);
            });
            Ok(())
        }));
        unsafe {
            web.add_SourceChanged(&mudou, &mut ficha)?;
            web.add_NewWindowRequested(&janela_nova, &mut ficha)?;
            web.add_WindowCloseRequested(&fechou, &mut ficha)?;
            // O filtro de navegação não vê iframes, que abririam `mailto:` ou `ms-*:` no sistema.
            // Um WebView2 anterior a junho de 2023 não tem este evento.
            if let Ok(web) = web.cast::<ICoreWebView2_18>() {
                let externo =
                    LaunchingExternalUriSchemeEventHandler::create(Box::new(|_, pedido| {
                        pedido.map_or(Ok(()), |p| p.SetCancel(true))
                    }));
                web.add_LaunchingExternalUriScheme(&externo, &mut ficha)?;
            }
        }
        Ok(())
    }

    fn ouvir_queda(&self, id: u32, web: &ICoreWebView2) -> windows::core::Result<()> {
        let tarefa = self.copia();
        let queda = ProcessFailedEventHandler::create(Box::new(move |_, falha| {
            let Some(falha) = falha else { return Ok(()) };
            let mut qual = Default::default();
            unsafe { falha.ProcessFailedKind(&mut qual)? };
            // Página lenta, iframe, vídeo e outros auxiliares o WebView2 recupera sozinho.
            let navegador = qual == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;
            if navegador || qual == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED {
                tarefa.depois(move |t| t.caiu(id, navegador));
            }
            Ok(())
        }));
        unsafe { web.add_ProcessFailed(&queda, &mut 0) }
    }

    /// Roda quando o evento atual do WebView2 já terminou. Chamado do fio da janela,
    /// `run_on_main_thread` roda na hora, ainda dentro do evento; por isso a volta por outro fio.
    fn depois(&self, acao: impl FnOnce(&Self) + Send + 'static) {
        let tarefa = self.copia();
        async_runtime::spawn(async move {
            let app = tarefa.app.clone();
            let _ = app.run_on_main_thread(move || acao(&tarefa));
        });
    }

    /// `abas` vai antes: a interface só mostra o endereço da aba que já conhece como ativa.
    /// `abrindo` é o endereço pedido, porque uma aba nova ainda responde `about:blank`.
    fn avisar_abas(&self, abrindo: Option<&str>) {
        let (resumo, ativa, url) = palco(|p| {
            let url = match abrindo {
                Some(url) => Some(url.to_owned()),
                None => p.abas.get(&p.ativa).and_then(|a| a.web.url().ok()),
            };
            (p.resumo(), p.ativa, url)
        });
        avisar(&self.aviso, resumo);
        if let Some(url) = url {
            avisar(&self.aviso, pagina(ativa, &url));
        }
    }

    /// Devolve só as que ainda existiam, para um segundo pedido não fazer nada.
    fn fechar(&self, ids: &[u32]) -> Vec<u32> {
        let velhas: Vec<(u32, Aba)> = palco(|p| {
            let velhas = ids
                .iter()
                .filter_map(|id| p.abas.remove_entry(id))
                .collect();
            // Fechar uma aba de trás não mexe no que está na tela.
            if p.ativa != 0 && !p.abas.contains_key(&p.ativa) {
                p.ativar(p.abas.keys().last().copied().unwrap_or(0));
            }
            velhas
        });
        let fechadas: Vec<u32> = velhas.iter().map(|(id, _)| *id).collect();
        drop(velhas);
        if !fechadas.is_empty() {
            self.avisar_abas(None);
        }
        fechadas
    }

    /// Com `navegador`, caiu o processo principal, e todas as abas dele vão junto.
    fn caiu(&self, id: u32, navegador: bool) {
        self.limpou(id, Err(interno("o WebView2 fechou")));
        let ids: Vec<u32> = palco(|p| {
            let Some(processo) = p.abas.get(&id).map(|a| a.processo) else {
                return Vec::new();
            };
            let juntas =
                |(outra, a): &(&u32, &Aba)| **outra == id || (navegador && a.processo == processo);
            p.abas.iter().filter(juntas).map(|(id, _)| *id).collect()
        });
        for aba in self.fechar(&ids) {
            avisar(
                &self.aviso,
                json!({ "tipo": "caiu", "aba": aba, "quebrou": true }),
            );
        }
    }

    /// A resposta só sai com os dados apagados.
    ///
    /// Sem aba aberta, apaga a pasta inteira. Pedir ao motor não basta ali: nas provas, os cookies
    /// voltaram, provavelmente porque o processo da última aba ainda gravava os dele ao fechar.
    /// Com aba aberta, um WebView invisível pede a limpeza ao motor.
    fn limpar(&self, tx: &Resposta) -> Resultado<()> {
        if palco(|p| p.abas.is_empty()) {
            let (pasta, tx) = (self.pasta.clone(), tx.clone());
            async_runtime::spawn_blocking(move || {
                let _ = tx.try_send(apagar_pasta(&pasta).map(|()| json!({})).map_err(interno));
            });
            return Ok(());
        }
        let id = palco(Palco::novo_id);
        let web = self.construir(self.pasta.clone(), |b| {
            b.with_visible(false).with_focused(false)
        })?;
        let nucleo = web.webview();
        self.ouvir_queda(id, &nucleo).map_err(interno)?;
        let tarefa = self.copia();
        let pronto = ClearBrowsingDataCompletedHandler::create(Box::new(move |r| {
            tarefa.depois(move |t| t.limpou(id, r.map_err(interno)));
            Ok(())
        }));
        unsafe {
            nucleo
                .cast::<ICoreWebView2_13>()
                .and_then(|w| w.Profile())
                .and_then(|p| p.cast::<ICoreWebView2Profile2>())
                .and_then(|p| p.ClearBrowsingDataAll(&pronto))
                .map_err(interno)?;
        }
        palco(|p| p.limpezas.insert(id, (web, tx.clone())));
        Ok(())
    }

    fn limpou(&self, id: u32, r: Resultado<()>) {
        if let Some((web, tx)) = palco(|p| p.limpezas.remove(&id)) {
            drop(web);
            let _ = tx.try_send(r.map(|()| json!({})));
        }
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
                let Some(web) = palco(|p| p.abas.get(&p.ativa).map(|a| a.web.webview())) else {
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
                    if let Some(a) = p.abas.get(&p.ativa) {
                        let _ = a.web.set_visible(false);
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
                // Este WebView é parte da interface: só mostra o menu e nunca abre endereço.
                let menu = self.construir(self.pasta.with_file_name("menu"), |b| {
                    b.with_transparent(true)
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
                        .with_html(include_str!("../menu-windows.html"))
                })?;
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
        let dos_sites: Vec<u32> = palco(|p| p.abas.values().map(|a| a.processo).collect());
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

fn pode_navegar(url: &str) -> bool {
    url == "about:blank"
        || (cfg!(feature = "prova") && url.starts_with("edge://crash"))
        || endereco::conferir(url).is_ok()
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
