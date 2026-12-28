//! Windows: cada site é um WebView2 filho, criado pelo wry e desconhecido pelo Tauri.
//!
//! O `add_child` do Tauri não serve: ele coloca `__TAURI_INTERNALS__` em toda página.

mod baixas;
mod casca;
mod eventos;
mod local;
mod pedidos;

use crate::{Erro, Locais, Resultado, regras, sobras::Caderno};
use base64::{Engine, prelude::BASE64_STANDARD};
use casca::{Escolha, Temporario};
use eventos::Visita;
use local::Local;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::{
    borrow::Cow,
    cell::{Cell, RefCell},
    collections::BTreeMap,
    path::{Path, PathBuf},
    rc::Rc,
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};
use tauri::{
    AppHandle, Manager, Runtime, WebviewWindow, WindowEvent, async_runtime, ipc::Channel,
    plugin::PluginApi,
};
use webview2_com::{
    CallDevToolsProtocolMethodCompletedHandler, CapturePreviewCompletedHandler,
    ClearBrowsingDataCompletedHandler, ExecuteScriptCompletedHandler,
    Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG,
        COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC, COREWEBVIEW2_PREFERRED_COLOR_SCHEME_AUTO,
        COREWEBVIEW2_PREFERRED_COLOR_SCHEME_DARK, COREWEBVIEW2_PREFERRED_COLOR_SCHEME_LIGHT,
        ICoreWebView2, ICoreWebView2_3, ICoreWebView2_13, ICoreWebView2_14, ICoreWebView2Profile2,
    },
    TrySuspendCompletedHandler, take_pwstr,
};
use windows::{
    Win32::UI::{
        Input::KeyboardAndMouse::{
            INPUT, INPUT_0, INPUT_MOUSE, MOUSE_EVENT_FLAGS, MOUSEEVENTF_LEFTDOWN,
            MOUSEEVENTF_LEFTUP, MOUSEINPUT, SendInput,
        },
        WindowsAndMessaging::SetCursorPos,
    },
    core::{BOOL, HSTRING, Interface, PWSTR, w},
};
use wry::{
    Rect, WebContext, WebView, WebViewBuilder, WebViewExtWindows,
    dpi::{LogicalPosition, LogicalSize},
    http::Response,
};

const PROTOCOLO: &str = "prova";
const BASE_LOCAL: &str = "http://prova.localhost/";
/// Uma página travada pode nunca responder. A foto e a suspensão seguem sem ela.
const ESPERA_DA_PAGINA: Duration = Duration::from_secs(2);
/// Quantos endereços de antes e de depois uma aba que dorme guarda.
const HISTORICO: usize = 50;

type Resposta = async_runtime::Sender<Resultado<Value>>;

pub struct Paginas<R: Runtime>(Arc<Casa<R>>);

/// O que existe uma vez só, e qualquer fio pode usar.
struct Casa<R: Runtime> {
    app: AppHandle<R>,
    aviso: Mutex<Option<Channel<Value>>>,
    locais: Locais,
    dados: PathBuf,
    temporario: Temporario,
    /// O que está baixando agora, para achar a sobra se o app fechar no meio.
    caderno: Caderno,
    /// Chegou pelo "Abrir com" e a interface ainda não buscou.
    recebido: Mutex<Option<PathBuf>>,
    /// Quem cria WebView e quem apaga a pasta dos dados não podem andar juntos.
    vez: async_runtime::Mutex<()>,
}

struct Aba {
    /// Falta quando a aba está suspensa.
    web: Option<WebView>,
    /// Processo do navegador. Guardado porque, depois de uma queda, não dá mais para perguntar.
    processo: u32,
    visivel: bool,
    /// Aba que abriu esta, ou 0.
    abridora: u32,
    visita: Rc<Visita>,
}

impl Aba {
    fn nucleo(&self) -> Option<ICoreWebView2> {
        self.web.as_ref().map(|w| w.webview())
    }
}

/// Os WebViews só podem ser usados no fio da janela, então moram nele.
#[derive(Default)]
struct Palco {
    abas: BTreeMap<u32, Aba>,
    ativa: u32,
    ultima: u32,
    cima: f64,
    baixo: f64,
    /// Uma foto está no lugar do site, para a interface poder passar por cima. Só um comando dela
    /// tira isto: uma aba que o site abre ou fecha não aparece por cima do menu.
    coberto: bool,
    minimizada: bool,
    sobreposto: Option<WebView>,
    /// O tema que os sites veem. Falta quando seguem o Windows.
    escuro: Option<bool>,
    /// De abas que fecharam no meio de uma baixa. Saem quando ela termina.
    presos: Vec<(WebView, Rc<Visita>)>,
    /// Perfil das abas anônimas abertas. Uma pasta nova a cada vez que a última fecha.
    anonimo: Option<PathBuf>,
    /// Abas anônimas que ainda estão sendo criadas.
    criando_anonima: u32,
    /// Limpezas de dados em andamento: o WebView que limpa e quem espera a resposta.
    limpezas: BTreeMap<u32, (WebView, Resposta)>,
}

thread_local! {
    static PALCO: RefCell<Palco> = RefCell::default();
    /// Cópia de `Palco::ativa` que os eventos podem ler a qualquer hora.
    static ATIVA: Cell<u32> = const { Cell::new(0) };
}

/// Nunca crie um WebView aqui dentro: a criação processa mensagens da janela, que podem
/// chegar de novo a esta função.
fn palco<T>(f: impl FnOnce(&mut Palco) -> T) -> T {
    PALCO.with_borrow_mut(f)
}

fn interno(e: impl std::fmt::Display) -> Erro {
    Erro::Interno(e.to_string())
}

/// O WebView2 responde por ponteiro. Se ele falhar, vale o vazio.
unsafe fn valor<T: Default>(f: impl FnOnce(*mut T) -> windows::core::Result<()>) -> T {
    let mut valor = T::default();
    match f(&mut valor) {
        Ok(()) => valor,
        Err(_) => T::default(),
    }
}

unsafe fn sim(f: impl FnOnce(*mut BOOL) -> windows::core::Result<()>) -> bool {
    unsafe { valor(f) }.as_bool()
}

unsafe fn texto(f: impl FnOnce(*mut PWSTR) -> windows::core::Result<()>) -> String {
    let mut texto = PWSTR::null();
    let _ = f(&mut texto);
    take_pwstr(texto)
}

impl<R: Runtime> Casa<R> {
    fn avisar(&self, dados: Value) {
        if let Some(canal) = self.aviso.lock().ok().and_then(|c| c.clone()) {
            let _ = canal.send(dados);
        }
    }
}

impl<R: Runtime> Paginas<R> {
    pub fn novo<C: DeserializeOwned>(
        app: &AppHandle<R>,
        _api: PluginApi<R, C>,
        locais: Locais,
    ) -> Resultado<Self> {
        let pasta = app.path().app_local_data_dir().map_err(interno)?;
        Ok(Self(Arc::new(Casa {
            app: app.clone(),
            aviso: Mutex::default(),
            locais,
            // Pasta separada da interface: outro perfil e outro conjunto de processos.
            dados: pasta.join("sites"),
            temporario: Temporario::novo(pasta.join("temporario")),
            caderno: Caderno::novo(pasta.join("andando.json")),
            recebido: Mutex::new(casca::do_abrir_com()),
            vez: async_runtime::Mutex::default(),
        })))
    }

    /// O que um segundo Qoto recebeu ao abrir. Só o Rust do app chama: a interface não vê caminho.
    pub fn receber_de_outro(&self, argumentos: Vec<String>, pasta: String) {
        let casa = self.0.clone();
        // Fora do fio da janela: o arquivo pode estar na rede, e o segundo Qoto espera para fechar.
        async_runtime::spawn_blocking(move || {
            let Some(arquivo) = regras::arquivo_pedido(argumentos, Path::new(&pasta)) else {
                return;
            };
            if let Ok(mut recebido) = casa.recebido.lock() {
                *recebido = Some(arquivo);
            }
            // Se a interface ainda não ouve, `ouvir` avisa depois.
            casa.avisar(json!({ "tipo": "arquivoRecebido" }));
        });
    }

    /// Ao abrir, apaga o que um fechamento deixou pela metade. `interrompidas`: as baixas que o banco tinha
    /// como em andamento. Só o Rust do app chama, e fora do fio da janela.
    pub fn apagar_sobras(&self, interrompidas: &[u32]) {
        if let Ok(pasta) = self.0.app.path().download_dir() {
            self.0.caderno.apagar_sobras(interrompidas, &pasta);
        }
    }

    fn janela(&self) -> Resultado<WebviewWindow<R>> {
        self.0
            .app
            .get_webview_window("main")
            .ok_or_else(|| interno("sem janela"))
    }

    pub async fn ouvir(&self, canal: Channel<Value>) -> Resultado<Value> {
        let primeira = self
            .0
            .aviso
            .lock()
            .map_err(interno)?
            .replace(canal)
            .is_none();
        if primeira {
            let janela = self.janela()?;
            let outra = janela.clone();
            janela.on_window_event(move |e| {
                if let WindowEvent::CloseRequested { .. } = e {
                    baixas::fechar_o_app();
                }
                if let WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } = e {
                    // Se o palco estiver ocupado, quem o ocupa reposiciona ao terminar.
                    PALCO.with(|p| {
                        if let Ok(mut p) = p.try_borrow_mut() {
                            p.reposicionar(&outra);
                            if let WindowEvent::Resized(t) = e {
                                p.minimizada = t.width == 0 && t.height == 0;
                                p.mostrar();
                            }
                        }
                    });
                }
            });
        }
        let resposta = self.executar("ouvir", json!({})).await?;
        if self.0.recebido.lock().map_err(interno)?.is_some() {
            self.0.avisar(json!({ "tipo": "arquivoRecebido" }));
        }
        Ok(resposta)
    }

    pub async fn executar(&self, comando: &str, dados: Value) -> Resultado<Value> {
        if comando == "arquivoRecebido" {
            return self.receber().await;
        }
        let cria_ou_apaga = matches!(
            comando,
            "abrir"
                | "abrirLocal"
                | "trocar"
                | "navegar"
                | "voltar"
                | "avancar"
                | "recarregar"
                | "acordar"
                | "limparDados"
        );
        let _vez = match cria_ou_apaga {
            true => Some(self.0.vez.lock().await),
            false => None,
        };
        let (tx, mut rx) = async_runtime::channel(1);
        let tarefa = Tarefa {
            casa: self.0.clone(),
            janela: self.janela()?,
        };
        let comando = comando.to_owned();
        self.0
            .app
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

    /// Entrega uma vez só o arquivo do "Abrir com".
    async fn receber(&self) -> Resultado<Value> {
        let Some(origem) = self.0.recebido.lock().map_err(interno)?.take() else {
            return Ok(json!({}));
        };
        let casa = self.0.clone();
        async_runtime::spawn_blocking(move || {
            casca::receber(&origem, Escolha::Pagina, &casa.temporario)
        })
        .await
        .map_err(interno)?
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
        for web in self.vivas().filter_map(|a| a.web.as_ref()) {
            let _ = web.set_bounds(area);
        }
    }

    fn ativar(&mut self, id: u32) {
        self.ativa = id;
        ATIVA.set(id);
        if let Some(aba) = self.abas.get(&id) {
            aba.visita.sono.set(0);
        }
        self.mostrar();
    }

    /// No Windows o site fica por cima da interface. Ele sai da frente quando a interface tem algo
    /// a dizer no lugar dele: uma foto com o menu por cima, ou a tela de erro.
    fn mostrar(&mut self) {
        for (id, aba) in &mut self.abas {
            let da_vez = *id == self.ativa;
            // Antes de mostrar: na mesma hora o motor solta o que a página pediu escondida.
            aba.visita.a_vista(da_vez && !self.minimizada, self.coberto);
            let visivel = da_vez && !self.coberto && aba.visita.erro.get().is_none();
            if let Some(web) = &aba.web
                && aba.visivel != visivel
            {
                aba.visivel = visivel;
                let _ = web.set_visible(visivel);
            }
        }
    }

    /// Serve para abas e limpezas, e nunca se repete.
    fn novo_id(&mut self) -> u32 {
        self.ultima += 1;
        self.ultima
    }

    fn vivas(&self) -> impl Iterator<Item = &Aba> {
        self.abas.values().filter(|a| a.web.is_some())
    }

    /// Só vale para aba acordada.
    fn web(&self, dados: &Value) -> Resultado<&WebView> {
        self.abas
            .get(&numero(dados))
            .and_then(|a| a.web.as_ref())
            .ok_or(Erro::AbaInexistente)
    }

    fn resumo(&self) -> Value {
        json!({ "tipo": "abas", "ativa": self.ativa, "lista": self.abas.keys().collect::<Vec<_>>() })
    }
}

fn numero(dados: &Value) -> u32 {
    dados["aba"].as_u64().unwrap_or(0) as u32
}

fn ir(web: &ICoreWebView2, url: &str) -> Resultado<()> {
    unsafe { web.Navigate(&HSTRING::from(url)) }.map_err(interno)
}

/// Cada WebView recebe o tema antes de navegar: a página já nasce na cor certa.
fn vestir(web: &ICoreWebView2, anonima: bool, escuro: Option<bool>) -> windows::core::Result<()> {
    if anonima {
        // O perfil anônimo aceita o tema e não o usa. Este pedido é da aba, e dura enquanto ela existir.
        let valor = escuro.map_or("", |e| if e { "dark" } else { "light" });
        let dados = json!({ "features": [{ "name": "prefers-color-scheme", "value": valor }] });
        let nada = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(|_, _| Ok(())));
        return unsafe {
            web.CallDevToolsProtocolMethod(
                w!("Emulation.setEmulatedMedia"),
                &HSTRING::from(dados.to_string()),
                &nada,
            )
        };
    }
    let tema = match escuro {
        Some(true) => COREWEBVIEW2_PREFERRED_COLOR_SCHEME_DARK,
        Some(false) => COREWEBVIEW2_PREFERRED_COLOR_SCHEME_LIGHT,
        None => COREWEBVIEW2_PREFERRED_COLOR_SCHEME_AUTO,
    };
    unsafe {
        let perfil = web.cast::<ICoreWebView2_13>()?.Profile()?;
        perfil.SetPreferredColorScheme(tema)
    }
}

/// Como uma aba nasce.
#[derive(Default)]
struct Nova {
    anonima: bool,
    /// Abre sem ir para a tela.
    fundo: bool,
    abridora: u32,
    local: Option<Rc<Local>>,
    /// O endereço é um `blob:`, e a página que o criou pediu esta aba com um clique.
    documento: bool,
}

struct Tarefa<R: Runtime> {
    casa: Arc<Casa<R>>,
    janela: WebviewWindow<R>,
}

impl<R: Runtime> Tarefa<R> {
    /// `Ok(None)` quer dizer que a resposta chega depois, pelo `tx`.
    fn fazer(&self, comando: &str, dados: &Value, tx: &Resposta) -> Resultado<Option<Value>> {
        let nada = Ok(Some(json!({})));
        let id = numero(dados);
        match comando {
            "ouvir" => {
                // A interface recomeçou e não conhece as perguntas antigas.
                self.cancelar_todos_os_pedidos();
                let ids: Vec<u32> = palco(|p| p.abas.keys().copied().collect());
                let mut resposta = margens();
                resposta["ativa"] = ATIVA.get().into();
                resposta["lista"] = json!(ids);
                self.depois(move |t| {
                    if !ids.is_empty() {
                        t.avisar(palco(|p| p.resumo()));
                    }
                    for id in ids {
                        t.avisar_pagina(id);
                    }
                });
                Ok(Some(resposta))
            }
            "abrir" => {
                let ligado = |campo: &str| dados[campo].as_bool().unwrap_or(false);
                let nova = Nova {
                    anonima: ligado("anonima"),
                    fundo: ligado("fundo"),
                    ..Default::default()
                };
                if !nova.fundo {
                    palco(|p| p.coberto = false);
                }
                let id = self.criar(dados["url"].as_str().unwrap_or_default(), nova)?;
                self.focar(id);
                Ok(Some(json!({ "aba": id })))
            }
            "abrirLocal" => {
                let (local, url) = Local::novo(dados)?;
                let nova = Nova {
                    local: Some(local),
                    ..Default::default()
                };
                palco(|p| p.coberto = false);
                let id = self.criar(&url, nova)?;
                self.focar(id);
                Ok(Some(json!({ "aba": id })))
            }
            "trocar" => {
                self.trocar(id)?;
                nada
            }
            "fechar" => {
                self.fechar(&[id]);
                nada
            }
            // Só este arquivo pede.
            "acordar" => {
                self.acordar(ATIVA.get())?;
                nada
            }
            "navegar" => {
                self.navegar(id, dados["url"].as_str().unwrap_or_default())?;
                nada
            }
            "voltar" => Ok(Some(json!({ "voltou": self.passo(id, true)? }))),
            "avancar" => {
                self.passo(id, false)?;
                nada
            }
            "recarregar" => {
                self.recarregar(id)?;
                nada
            }
            "parar" => {
                let (web, _) = self.aba(id)?;
                self.cancelar_pedidos(id);
                if let Some(web) = web {
                    unsafe { web.Stop() }.map_err(interno)?;
                }
                nada
            }
            "suspender" => {
                self.suspender(id, tx)?;
                Ok(None)
            }
            "foto" => {
                let na_tela = palco(|p| {
                    let aba = p.abas.get(&id).ok_or(Erro::AbaInexistente)?;
                    Resultado::Ok(aba.nucleo().filter(|_| aba.visivel))
                })?;
                let Some(web) = na_tela else {
                    return Ok(Some(json!({ "foto": "" })));
                };
                let largura = dados["largura"].as_u64().unwrap_or(360) as u32;
                self.fotografar(&web, Some(largura), tx)?;
                Ok(None)
            }
            "responder" => {
                self.responder(dados);
                nada
            }
            "baixaCancelar" => {
                self.cancelar_baixa(dados["id"].as_u64().unwrap_or(0) as u32);
                nada
            }
            "baixaAbrir" => {
                let id = dados["id"].as_u64().unwrap_or(0) as u32;
                let (caminho, tx) = (self.lugar_da_baixa(id)?, tx.clone());
                casca::em_outro_fio(
                    move || casca::abrir_baixado(&caminho),
                    move |r| {
                        let _ = tx.try_send(r.map(|()| json!({})));
                    },
                );
                Ok(None)
            }
            "escolherArquivo" => {
                let dono = self.janela.hwnd().map_err(interno)?.0 as isize;
                let (casa, tx) = (self.casa.clone(), tx.clone());
                let qual = match dados["som"].as_bool() {
                    Some(true) => Escolha::Som,
                    _ => Escolha::Pagina,
                };
                casca::em_outro_fio(
                    move || match casca::escolher(dono, qual)? {
                        Some(caminho) => casca::receber(&caminho, qual, &casa.temporario),
                        None => Ok(json!({})),
                    },
                    move |r| {
                        let _ = tx.try_send(r);
                    },
                );
                Ok(None)
            }
            "layout" => {
                palco(|p| {
                    p.cima = dados["cima"].as_f64().unwrap_or(0.0);
                    p.baixo = dados["baixo"].as_f64().unwrap_or(0.0);
                    p.reposicionar(&self.janela);
                });
                nada
            }
            // A barra não some no Windows. O WebView2 não conta a rolagem, e um programa ao lado da página
            // divide os eventos com o site, que pode calar só o de subir e prender a barra escondida.
            // E o Windows não tem modo silencioso.
            "escutar" => nada,
            // No Windows o site fica por cima; quem divide o clique é o próprio sistema.
            "areas" | "barraDoSistema" | "esconderMiniatura" | "girar" | "quadrosIniciar"
            | "quadrosParar" => nada,
            "tema" => {
                let escuro = dados["escuro"].as_bool();
                let webs: Vec<_> = palco(|p| {
                    p.escuro = escuro;
                    p.vivas()
                        .filter_map(|a| Some((a.nucleo()?, a.visita.anonima)))
                        .collect()
                });
                for (web, anonima) in webs {
                    vestir(&web, anonima, escuro).map_err(interno)?;
                }
                nada
            }
            "margens" => Ok(Some(margens())),
            "informacoes" => Ok(Some(self.informacoes())),
            // A memória dos processos do WebView2 é medida de fora, pelo GitHub.
            "memoria" => Ok(Some(
                json!({ "abas": palco(|p| p.vivas().count()), "appMB": null }),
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
                    p.coberto = false;
                    p.mostrar();
                    p.sobreposto.take()
                });
                drop(velho);
                nada
            }
            "avaliar" => {
                let tx = tx.clone();
                palco(|p| {
                    p.web(dados)?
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
                palco(|p| p.web(dados)?.load_url("edge://crash").map_err(interno))?;
                nada
            }
            "registrar" => {
                registrar(dados["texto"].as_str().unwrap_or_default());
                nada
            }
            _ => Err(Erro::SemSuporte),
        }
    }

    // ------------------------------------------------------------------------- abas

    /// O WebView2 da aba falta se ela está suspensa.
    fn aba(&self, id: u32) -> Resultado<(Option<ICoreWebView2>, Rc<Visita>)> {
        palco(|p| p.abas.get(&id).map(|a| (a.nucleo(), a.visita.clone())))
            .ok_or(Erro::AbaInexistente)
    }

    fn visita(&self, id: u32) -> Option<Rc<Visita>> {
        self.aba(id).ok().map(|(_, visita)| visita)
    }

    fn abridora_viva(&self, id: u32) -> Option<u32> {
        palco(|p| {
            let abridora = p.abas.get(&id)?.abridora;
            p.abas.contains_key(&abridora).then_some(abridora)
        })
    }

    fn criar(&self, url: &str, nova: Nova) -> Resultado<u32> {
        let id = palco(Palco::novo_id);
        let mut visita = Visita::nova(id, nova.anonima, nova.local, url);
        if nova.documento {
            visita.documento = Some(eventos::sem_ponto(url).to_owned());
        }
        let visita = Rc::new(visita);
        let (web, processo) = self.montar(&visita, url).inspect_err(|_| self.soltar())?;
        palco(|p| {
            p.abas.insert(
                id,
                Aba {
                    web: Some(web),
                    processo,
                    visivel: false,
                    abridora: nova.abridora,
                    visita,
                },
            );
            p.reposicionar(&self.janela);
        });
        if !nova.fundo {
            self.ativar(id);
        }
        self.avisar_abas();
        if nova.fundo {
            self.avisar_pagina(id);
        }
        Ok(id)
    }

    /// Cria o WebView escondido, tranca, e só então navega.
    fn montar(&self, visita: &Rc<Visita>, url: &str) -> Resultado<(WebView, u32)> {
        let area = palco(|p| p.area(&self.janela));
        let anonima = visita.anonima;
        let pasta = if anonima {
            self.perfil_anonimo()?
        } else {
            self.casa.dados.clone()
        };
        let locais = self.casa.locais;
        // Sem `with_ipc_handler` e sem script de início: o site não recebe nada do app. Janela nova,
        // download e navegação são tratados em `ouvir_eventos`.
        let web = self.construir(pasta, |b| {
            let b = b
                .with_bounds(area)
                .with_visible(false)
                .with_focused(false)
                .with_incognito(anonima);
            if !cfg!(feature = "prova") {
                return b;
            }
            b.with_custom_protocol(PROTOCOLO.into(), move |_, pedido| {
                let caminho = pedido.uri().path().trim_start_matches('/');
                let (codigo, corpo) = match locais(caminho) {
                    Some(b) => (200, Cow::Borrowed(b)),
                    None => (404, Cow::Borrowed(&b""[..])),
                };
                let tipo = regras::tipo(caminho);
                let letras = if tipo.starts_with("text/") {
                    "; charset=utf-8"
                } else {
                    ""
                };
                Response::builder()
                    .status(codigo)
                    .header("Content-Type", format!("{tipo}{letras}"))
                    .body(corpo)
                    .unwrap_or_default()
            })
        });
        if anonima {
            palco(|p| p.criando_anonima -= 1);
        }
        let web = web?;
        eventos::trancar(&web)?;
        eventos::ouvir_janela(visita.id, &web).map_err(interno)?;
        let nucleo = web.webview();
        // Sem isto não dá para recusar um certificado inválido.
        nucleo
            .cast::<ICoreWebView2_14>()
            .map_err(|_| Erro::MotorAntigo)?;
        let processo = unsafe { valor(|p| nucleo.BrowserProcessId(p)) };
        self.ouvir_eventos(&nucleo, visita).map_err(interno)?;
        self.ouvir_queda(visita.id, &nucleo).map_err(interno)?;
        self.servir(&web, visita).map_err(interno)?;
        // Sem o tema certo, a aba ainda serve.
        let _ = vestir(&nucleo, anonima, palco(|p| p.escuro));
        ir(&nucleo, url)?;
        Ok((web, processo))
    }

    /// Conta a aba que vai nascer, para a pasta não ser apagada antes disso.
    fn perfil_anonimo(&self) -> Resultado<PathBuf> {
        palco(|p| {
            let pasta = match p.anonimo.take() {
                Some(pasta) => pasta,
                None => self.casa.temporario.lugar("anonima").map_err(interno)?,
            };
            p.anonimo = Some(pasta.clone());
            p.criando_anonima += 1;
            Ok(pasta)
        })
    }

    fn construir(
        &self,
        pasta: PathBuf,
        montar: impl FnOnce(WebViewBuilder<'_>) -> WebViewBuilder<'_>,
    ) -> Resultado<WebView> {
        let mut contexto = WebContext::new(Some(pasta));
        // O wry liberaria som sem clique em qualquer site. Vale a regra normal do motor. Precisa ser
        // igual em todos: WebViews da mesma pasta não aceitam ajustes diferentes.
        let base = WebViewBuilder::new_with_web_context(&mut contexto).with_autoplay(false);
        montar(base).build_as_child(&self.janela).map_err(interno)
    }

    /// Troca o WebView da aba por um novo, que começa em `url`. Quem chama já pôs em `nova` o que
    /// deve ser lembrado. O velho só sai depois: se algo falhar, a aba continua como estava, e o
    /// motor não fecha no meio, o que apagaria os cookies de sessão.
    fn refazer(&self, id: u32, nova: Visita, url: &str) -> Resultado<()> {
        // Esta aba já teve página: uma baixa não a fecha.
        nova.mostrou.set(true);
        let nova = Rc::new(nova);
        let (web, processo) = self.montar(&nova, url).inspect_err(|_| self.soltar())?;
        // Enquanto o WebView nascia, a aba pode ter fechado.
        let trocada = palco(|p| {
            let Some(aba) = p.abas.get_mut(&id) else {
                return Err(web);
            };
            aba.processo = processo;
            aba.visivel = false;
            let velha = (
                aba.web.replace(web),
                std::mem::replace(&mut aba.visita, nova),
            );
            p.reposicionar(&self.janela);
            p.mostrar();
            Ok(velha)
        });
        match trocada {
            Ok((web, visita)) => {
                self.descartar(web, &visita);
                self.avisar_pagina(id);
                Ok(())
            }
            Err(sobra) => {
                drop(sobra);
                self.soltar();
                Err(Erro::AbaInexistente)
            }
        }
    }

    /// Traz de volta a aba suspensa, no endereço em que ela estava.
    fn acordar(&self, id: u32) -> Resultado<()> {
        let (web, velha) = self.aba(id)?;
        if web.is_some() {
            return Ok(());
        }
        let url = velha.indo.borrow().clone();
        let nova = Visita::nova(id, velha.anonima, velha.local.clone(), &url);
        nova.antes.replace(velha.antes.borrow().clone());
        nova.adiante.replace(velha.adiante.borrow().clone());
        nova.rolagem.set(velha.rolagem.get());
        nova.titulo.replace(velha.titulo.borrow().clone());
        self.refazer(id, nova, &url)
    }

    fn trocar(&self, id: u32) -> Resultado<()> {
        if id != 0 {
            self.acordar(id)?;
        }
        eventos::esquecer_tecla();
        palco(|p| p.coberto = false);
        self.ativar(id);
        self.avisar_abas();
        self.focar(id);
        Ok(())
    }

    /// O teclado passa a valer na página: setas e espaço rolam sem precisar clicar antes.
    fn focar(&self, id: u32) {
        let na_tela = palco(|p| {
            let aba = p.abas.get(&id).filter(|a| a.visivel)?;
            aba.web.as_ref().map(|w| w.controller())
        });
        if let Some(web) = na_tela {
            let _ = unsafe { web.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC) };
        }
    }

    fn ativar(&self, id: u32) {
        let velha = ATIVA.get();
        palco(|p| p.ativar(id));
        if velha != id {
            self.cancelar_pedidos(velha);
        }
    }

    fn navegar(&self, id: u32, url: &str) -> Resultado<()> {
        let (web, visita) = self.aba(id)?;
        self.cancelar_pedidos(id);
        let nova = match (web, visita.maquina()) {
            // De um HTML do computador para um site: vira uma aba comum, que não lê a pasta.
            (_, maquina @ Some(_)) if regras::destino(url, maquina) != regras::Destino::Aqui => {
                Visita::nova(id, visita.anonima, None, url)
            }
            (Some(web), _) => return ir(&web, url),
            (None, _) => {
                let nova = Visita::nova(id, visita.anonima, visita.local.clone(), url);
                let mut antes = visita.antes.borrow().clone();
                antes.push(visita.indo.borrow().clone());
                nova.antes.replace(antes);
                nova
            }
        };
        self.refazer(id, nova, url)
    }

    /// Volta ou avança uma página. Falso se não havia para onde ir.
    fn passo(&self, id: u32, para_tras: bool) -> Resultado<bool> {
        let (web, visita) = self.aba(id)?;
        self.cancelar_pedidos(id);
        if let Some(web) = &web {
            if para_tras && visita.descobrir(web) {
                // Se outra tentativa já começou, ela tomaria o lugar da página que voltou.
                let _ = unsafe { web.Stop() };
                self.avisar_pagina(id);
                return Ok(true);
            }
            let andou = unsafe {
                if para_tras {
                    let pode = sim(|s| web.CanGoBack(s));
                    pode.then(|| web.GoBack())
                } else {
                    let pode = sim(|s| web.CanGoForward(s));
                    pode.then(|| web.GoForward())
                }
            };
            if let Some(r) = andou {
                return r.map(|()| true).map_err(interno);
            }
        }
        // A página de antes de a aba dormir: o WebView novo não a conhece, e nasce outro nela.
        let mut antes = visita.antes.borrow().clone();
        let mut adiante = visita.adiante.borrow().clone();
        let (de, para) = match para_tras {
            true => (&mut antes, &mut adiante),
            false => (&mut adiante, &mut antes),
        };
        let Some(url) = de.pop() else {
            self.acordar(id)?;
            return Ok(false);
        };
        para.push(visita.url(web.as_ref()));
        let nova = Visita::nova(id, visita.anonima, visita.local.clone(), &url);
        nova.antes.replace(antes);
        nova.adiante.replace(adiante);
        self.refazer(id, nova, &url)?;
        Ok(true)
    }

    fn recarregar(&self, id: u32) -> Resultado<()> {
        let (web, visita) = self.aba(id)?;
        self.cancelar_pedidos(id);
        match web {
            None => self.acordar(id),
            // Quando a página não abriu, o WebView2 pode ainda estar na anterior.
            Some(web) if visita.erro.get().is_some() => {
                let url = visita.indo.borrow().clone();
                ir(&web, &url)
            }
            Some(web) => unsafe { web.Reload() }.map_err(interno),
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
        for (id, aba) in velhas {
            self.cancelar_pedidos(id);
            self.descartar(aba.web, &aba.visita);
        }
        if !fechadas.is_empty() {
            self.soltar();
            self.avisar_abas();
            // A que veio para a tela pode estar suspensa. Espera a vez, como um comando.
            if self.aba(ATIVA.get()).is_ok_and(|(web, _)| web.is_none()) {
                let paginas = Paginas(self.casa.clone());
                async_runtime::spawn(async move { paginas.executar("acordar", json!({})).await });
            }
        }
        fechadas
    }

    /// Fecha o WebView. Se ele está baixando, esvazia a página e espera a baixa terminar.
    fn descartar(&self, web: Option<WebView>, visita: &Rc<Visita>) {
        visita.morta.set(true);
        if let Some(web) = web
            && baixas::andando(visita.id)
        {
            let _ = web.set_visible(false);
            let _ = web.load_url("about:blank");
            palco(|p| p.presos.push((web, visita.clone())));
        }
    }

    /// Fecha os WebViews que já terminaram de baixar, e apaga o perfil anônimo sem uso.
    fn soltar(&self) {
        let (soltos, perfil) = palco(|p| {
            let soltos: Vec<_> = p
                .presos
                .extract_if(.., |(_, v)| !baixas::andando(v.id))
                .collect();
            let em_uso = p.criando_anonima > 0
                || p.abas.values().any(|a| a.visita.anonima)
                || p.presos.iter().any(|(_, v)| v.anonima);
            (soltos, if em_uso { None } else { p.anonimo.take() })
        });
        drop(soltos);
        if let Some(perfil) = perfil {
            async_runtime::spawn_blocking(move || casca::apagar_pasta(&perfil));
        }
    }

    /// Com `navegador`, caiu o processo principal, e todas as abas dele vão junto.
    fn caiu(&self, id: u32, navegador: bool) {
        self.limpou(id, Err(interno("o WebView2 fechou")));
        let ids: Vec<u32> = palco(|p| {
            let Some(processo) = p.abas.get(&id).map(|a| a.processo) else {
                return Vec::new();
            };
            let juntas = |(outra, a): &(&u32, &Aba)| {
                **outra == id || (navegador && a.web.is_some() && a.processo == processo)
            };
            p.abas.iter().filter(juntas).map(|(id, _)| *id).collect()
        });
        if navegador {
            self.perder_baixas(&ids);
            // Uma aba já fechada, que só esperava a baixa.
            self.perder_baixas(&[id]);
        }
        for aba in self.fechar(&ids) {
            self.avisar(json!({ "tipo": "caiu", "aba": aba, "quebrou": true }));
        }
    }

    // -------------------------------------------------------------------- suspensão

    /// Se tirar a aba da memória não atrapalha ninguém. A última acordada fica: sem nenhuma, o motor
    /// fecha, e quem entrou em um site sem "lembrar de mim" teria de entrar de novo.
    fn pode_dormir(id: u32, visita: &Visita) -> bool {
        let ultima = palco(|p| !p.vivas().any(|a| a.visita.id != id && !a.visita.anonima));
        ATIVA.get() != id
            && !baixas::andando(id)
            && !visita.som.get()
            // Um documento da memória não teria de onde voltar.
            && visita.documento.is_none()
            && (visita.anonima || !ultima)
    }

    /// Guarda endereço, histórico e rolagem, e destrói o WebView. `acordar` traz de volta.
    fn suspender(&self, id: u32, tx: &Resposta) -> Resultado<()> {
        let (web, visita) = self.aba(id)?;
        let pronto = |tx: &Resposta| {
            let _ = tx.try_send(Ok(json!({})));
        };
        let Some(web) = web.filter(|_| Self::pode_dormir(id, &visita)) else {
            pronto(tx);
            return Ok(());
        };
        self.cancelar_pedidos(id);
        if visita.anonima {
            // Destruir apagaria os cookies dela, que só existem na memória. O motor a congela.
            let tx = tx.clone();
            let congelou = TrySuspendCompletedHandler::create(Box::new(move |_, _| {
                pronto(&tx);
                Ok(())
            }));
            let web = web.cast::<ICoreWebView2_3>().map_err(interno)?;
            return unsafe { web.TrySuspend(&congelou) }.map_err(interno);
        }
        // Quem voltar para a aba e sair de novo não pode ser pego pelo prazo da tentativa velha.
        let sono = palco(Palco::novo_id);
        visita.sono.set(sono);
        visita.historico.replace(Value::Null);
        let (v, w) = (visita.clone(), web.clone());
        let t = self.copia();
        let resposta = tx.clone();
        // O WebView2 só entrega a lista de páginas visitadas por este caminho.
        let listou = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(
            move |r, historico: String| {
                if r.is_ok() {
                    v.historico
                        .replace(serde_json::from_str(&historico).unwrap_or_default());
                }
                let onde =
                    ExecuteScriptCompletedHandler::create(Box::new(move |r, onde: String| {
                        if r.is_ok()
                            && let Ok((x, y)) = serde_json::from_str::<(f64, f64)>(&onde)
                        {
                            v.rolagem.set(Some((x, y)));
                        }
                        t.depois(move |t| t.dormir(id, sono, &resposta));
                        Ok(())
                    }));
                unsafe { w.ExecuteScript(w!("[scrollX,scrollY]"), &onde) }
            },
        ));
        let resposta = tx.clone();
        self.depois_de(ESPERA_DA_PAGINA, move |t| t.dormir(id, sono, &resposta));
        unsafe {
            web.CallDevToolsProtocolMethod(w!("Page.getNavigationHistory"), w!("{}"), &listou)
        }
        .map_err(interno)
    }

    /// Roda uma vez pela resposta da página e outra pelo prazo. A segunda já encontra a aba dormindo.
    fn dormir(&self, id: u32, sono: u32, tx: &Resposta) {
        let vale = |(web, visita): &(Option<ICoreWebView2>, Rc<Visita>)| {
            web.is_some() && visita.sono.get() == sono && Self::pode_dormir(id, visita)
        };
        if let Some((web, visita)) = self.aba(id).ok().filter(vale) {
            let (antes, adiante) = regras::enderecos(&visita.historico.take());
            visita.antes.borrow_mut().extend(antes);
            if !adiante.is_empty() {
                visita.adiante.replace(adiante);
            }
            for lista in [&visita.antes, &visita.adiante] {
                let mut lista = lista.borrow_mut();
                let sobra = lista.len().saturating_sub(HISTORICO);
                lista.drain(..sobra);
            }
            let agora = visita.pagina(web.as_ref());
            visita
                .titulo
                .replace(agora["titulo"].as_str().unwrap_or_default().to_owned());
            let url = visita.url(web.as_ref());
            visita.indo.replace(url);
            visita.dormiu();
            drop(palco(|p| p.abas.get_mut(&id).and_then(|a| a.web.take())));
            self.avisar_pagina(id);
        }
        let _ = tx.try_send(Ok(json!({})));
    }

    // -------------------------------------------------------------------- avisos

    fn avisar(&self, dados: Value) {
        self.casa.avisar(dados);
    }

    fn tem_quem_ouca(&self) -> bool {
        self.casa.aviso.lock().is_ok_and(|c| c.is_some())
    }

    /// `abas` vai antes: a interface só mostra o endereço da aba que já conhece como ativa.
    fn avisar_abas(&self) {
        self.avisar(palco(|p| p.resumo()));
        self.avisar_pagina(ATIVA.get());
    }

    fn avisar_pagina(&self, id: u32) {
        let pagina = palco(|p| {
            // Um erro novo tira o site da frente, e a página que volta a abrir o traz.
            p.mostrar();
            let aba = p.abas.get(&id)?;
            aba.visita.marcada.set(false);
            Some(aba.visita.pagina(aba.nucleo().as_ref()))
        });
        if let Some(pagina) = pagina {
            self.avisar(pagina);
        }
    }

    /// Roda quando o evento atual do WebView2 já terminou. Chamado do fio da janela,
    /// `run_on_main_thread` roda na hora, ainda dentro do evento; por isso a volta por outro fio.
    fn depois(&self, acao: impl FnOnce(&Self) + Send + 'static) {
        self.depois_de(Duration::ZERO, acao);
    }

    fn depois_de(&self, tempo: Duration, acao: impl FnOnce(&Self) + Send + 'static) {
        let tarefa = self.copia();
        async_runtime::spawn_blocking(move || {
            thread::sleep(tempo);
            let app = tarefa.casa.app.clone();
            let _ = app.run_on_main_thread(move || acao(&tarefa));
        });
    }

    fn copia(&self) -> Self {
        Self {
            casa: self.casa.clone(),
            janela: self.janela.clone(),
        }
    }

    // -------------------------------------------------------------------- dados

    /// A resposta só sai com os dados apagados.
    ///
    /// Sem aba acordada, apaga a pasta inteira. Pedir ao motor não basta ali: nas provas, os cookies
    /// voltaram, provavelmente porque o processo da última aba ainda gravava os dele ao fechar.
    /// Com aba acordada, um WebView invisível pede a limpeza ao motor.
    fn limpar(&self, tx: &Resposta) -> Resultado<()> {
        let em_uso = palco(|p| {
            p.vivas().any(|a| !a.visita.anonima) || p.presos.iter().any(|(_, v)| !v.anonima)
        });
        if !em_uso {
            let (pasta, tx) = (self.casa.dados.clone(), tx.clone());
            async_runtime::spawn_blocking(move || {
                let r = casca::apagar_pasta(&pasta);
                let _ = tx.try_send(r.map(|()| json!({})).map_err(interno));
            });
            return Ok(());
        }
        let id = palco(Palco::novo_id);
        let web = self.construir(self.casa.dados.clone(), |b| {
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
        // Os outros comandos esperam este. Sem prazo, um motor travado pararia o navegador inteiro.
        self.depois_de(Duration::from_secs(30), move |t| {
            t.limpou(id, Err(interno("o WebView2 não respondeu")));
        });
        Ok(())
    }

    fn limpou(&self, id: u32, r: Resultado<()>) {
        if let Some((web, tx)) = palco(|p| p.limpezas.remove(&id)) {
            drop(web);
            let _ = tx.try_send(r.map(|()| json!({})));
        }
    }

    // -------------------------------------------------------------------- imagem e menu

    /// Sem `largura`, vai do tamanho da tela. Se a página não responder, a foto vai vazia.
    fn fotografar(
        &self,
        web: &ICoreWebView2,
        largura: Option<u32>,
        tx: &Resposta,
    ) -> Resultado<()> {
        let destino = casca::fluxo(&[]).map_err(interno)?;
        let (origem, resposta) = (destino.clone(), tx.clone());
        let pronto = CapturePreviewCompletedHandler::create(Box::new(move |r| {
            let foto = r.and_then(|()| casca::ler(&origem)).map_err(interno);
            async_runtime::spawn_blocking(move || {
                let menor = foto.and_then(|foto| match largura {
                    Some(largura) => casca::reduzir(&foto, largura, casca::Formato::Jpeg),
                    None => Ok(foto),
                });
                let _ = resposta.try_send(menor.map(|b| {
                    json!({ "foto": format!("data:image/jpeg;base64,{}", BASE64_STANDARD.encode(b)) })
                }));
            });
            Ok(())
        }));
        unsafe {
            web.CapturePreview(
                COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG,
                &destino,
                &pronto,
            )
        }
        .map_err(interno)?;
        let tx = tx.clone();
        self.depois_de(ESPERA_DA_PAGINA, move |_| {
            let _ = tx.try_send(Ok(json!({ "foto": "" })));
        });
        Ok(())
    }

    fn menu(&self, dados: &Value, tx: &Resposta) -> Resultado<Option<Value>> {
        match dados["tecnica"].as_str().unwrap_or_default() {
            "foto" => {
                let na_tela = palco(|p| {
                    let aba = p.abas.get(&p.ativa).filter(|a| a.visivel)?;
                    aba.nucleo()
                });
                let Some(web) = na_tela else {
                    return Ok(Some(json!({})));
                };
                self.fotografar(&web, None, tx)?;
                Ok(None)
            }
            "foto-pronta" => {
                palco(|p| {
                    p.coberto = true;
                    p.mostrar();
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
                let casa = self.casa.clone();
                // Este WebView é parte da interface: só mostra o menu e nunca abre endereço.
                let menu = self.construir(self.casa.dados.with_file_name("menu"), |b| {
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
                                casa.avisar(json!({ "tipo": "menu", "item": item }));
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
        let dos_sites: Vec<u32> = palco(|p| p.vivas().map(|a| a.processo).collect());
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
            "silencioso": false,
            "mesmoProcesso": { "interface": interface },
            "auto": std::env::var_os("QOTO_PROVA_AUTO").is_some(),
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

fn margens() -> Value {
    json!({ "cima": 0, "baixo": 0, "esquerda": 0, "direita": 0, "teclado": 0 })
}

/// O GitHub acompanha as provas por este arquivo.
fn registrar(texto: &str) {
    use std::io::Write;
    let Some(caminho) = std::env::var_os("QOTO_PROVA_LOG") else {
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
