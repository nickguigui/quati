//! O que o WebView2 conta de cada página, e o que sai disso para a interface.
//!
//! Os eventos chegam no meio de outras chamadas, até com o `PALCO` emprestado. Aqui dentro só vale
//! mexer na `Visita`, avisar a interface ou marcar trabalho com `depois`.

use super::{Nova, Tarefa, baixas, casca, interno, local::Local, regras, sim, texto, valor};
use crate::Resultado;
use base64::{Engine, prelude::BASE64_STANDARD};
use regras::{Conteudo, Destino, Freio, Teclado, Volta};
use serde_json::{Value, json};
use std::{
    cell::{Cell, RefCell},
    collections::BTreeMap,
    rc::Rc,
    time::{Duration, Instant},
};
use tauri::{Runtime, async_runtime};
use webview2_com::{
    ContentLoadingEventHandler, DOMContentLoadedEventHandler, DocumentTitleChangedEventHandler,
    DownloadStartingEventHandler, FaviconChangedEventHandler, GetFaviconCompletedHandler,
    HistoryChangedEventHandler, IsDocumentPlayingAudioChangedEventHandler,
    LaunchingExternalUriSchemeEventHandler,
    Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG,
        COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
        COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_CANCEL, ICoreWebView2, ICoreWebView2_2,
        ICoreWebView2_4, ICoreWebView2_8, ICoreWebView2_14, ICoreWebView2_15, ICoreWebView2_18,
        ICoreWebView2_26, ICoreWebView2_27, ICoreWebView2ContentLoadingEventArgs,
        ICoreWebView2Controller, ICoreWebView2Deferral, ICoreWebView2NavigationCompletedEventArgs,
        ICoreWebView2NavigationCompletedEventArgs2, ICoreWebView2NavigationStartingEventArgs,
        ICoreWebView2NewWindowRequestedEventArgs, ICoreWebView2NewWindowRequestedEventArgs3,
    },
    NavigationCompletedEventHandler, NavigationStartingEventHandler,
    NewWindowRequestedEventHandler, PermissionRequestedEventHandler, ProcessFailedEventHandler,
    SaveFileSecurityCheckStartingEventHandler, ScreenCaptureStartingEventHandler,
    ScriptDialogOpeningEventHandler, ServerCertificateErrorDetectedEventHandler,
    SourceChangedEventHandler, WindowCloseRequestedEventHandler,
};
use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        UI::{
            Input::KeyboardAndMouse::{GetAsyncKeyState, VK_RETURN, VK_SPACE},
            Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
            WindowsAndMessaging::{GetParent, WM_DESTROY, WM_NCDESTROY, WM_PARENTNOTIFY},
        },
    },
    core::{HSTRING, Interface},
};
use wry::{WebView, WebViewExtWindows};

/// A interface não aceita ícone maior. Vale o lado, em pontos.
const LADO_DO_ICONE: u32 = 64;
const MAXIMO_TITULO: usize = 1000;

/// A vida de um WebView. Quando a aba dorme e volta, ela ganha outra.
pub struct Visita {
    pub id: u32,
    pub anonima: bool,
    pub local: Option<Rc<Local>>,
    /// O `blob:` que esta aba nasceu para mostrar. É o único que ela abre.
    pub documento: Option<String>,
    /// Páginas paradas até a aba que pediram achar o documento.
    paradas: RefCell<Vec<ICoreWebView2Deferral>>,
    /// O WebView saiu da aba. Só continua aberto para terminar uma baixa.
    pub morta: Cell<bool>,
    /// Endereço que está abrindo, que não abriu, ou em que a aba dormiu.
    pub indo: RefCell<String>,
    pub titulo: RefCell<String>,
    pub erro: Cell<Option<&'static str>>,
    /// Falso em uma janela que só serviu para começar uma baixa.
    pub mostrou: Cell<bool>,
    pub som: Cell<bool>,
    /// Páginas de antes de a aba dormir, que o WebView novo não conhece. A mais próxima é a última.
    pub antes: RefCell<Vec<String>>,
    pub adiante: RefCell<Vec<String>>,
    pub rolagem: Cell<Option<(f64, f64)>>,
    /// Qual tentativa de suspender vale. Zero se a pessoa voltou para a aba no meio.
    pub sono: Cell<u32>,
    /// O histórico que o motor contou para essa tentativa.
    pub historico: RefCell<Value>,
    pub freios: RefCell<Freios>,
    /// Endereço para onde a página quis sair, e o app não deixou.
    recusada: RefCell<Option<String>>,
    /// O que a página pedir ao reaparecer é pedido velho: ela esteve atrás de outra aba, a janela
    /// ficou minimizada, ou a pessoa acabou de negar a localização.
    pub fora: Cell<bool>,
    volta: Cell<Option<Volta>>,
    /// Quem a pessoa deixou saber onde ela está, até a página trocar.
    pub lugar: RefCell<Option<String>>,
    /// Já há um aviso `pagina` marcado para sair.
    pub marcada: Cell<bool>,
    icone_marcado: Cell<bool>,
    navegacao: Cell<u64>,
    carregando: Cell<bool>,
    progresso: Cell<f64>,
    conteudo: Cell<Conteudo>,
    /// O endereço que está abrindo tem certificado inválido.
    certificado_ruim: Cell<bool>,
    /// Onde `rolagem.js` roda na página de agora, ou 0.
    pub mundo: Cell<i64>,
}

impl Visita {
    pub fn nova(id: u32, anonima: bool, local: Option<Rc<Local>>, url: &str) -> Self {
        Self {
            id,
            anonima,
            local,
            documento: None,
            paradas: RefCell::default(),
            morta: Cell::default(),
            indo: RefCell::new(url.to_owned()),
            titulo: RefCell::default(),
            erro: Cell::default(),
            mostrou: Cell::default(),
            som: Cell::default(),
            antes: RefCell::default(),
            adiante: RefCell::default(),
            rolagem: Cell::default(),
            sono: Cell::default(),
            historico: RefCell::default(),
            freios: RefCell::new(Freios::novos(id)),
            recusada: RefCell::default(),
            fora: Cell::default(),
            volta: Cell::default(),
            lugar: RefCell::default(),
            marcada: Cell::default(),
            icone_marcado: Cell::default(),
            navegacao: Cell::default(),
            carregando: Cell::new(true),
            progresso: Cell::new(0.1),
            conteudo: Cell::default(),
            certificado_ruim: Cell::default(),
            mundo: Cell::default(),
        }
    }

    pub fn na_frente(&self) -> bool {
        !self.morta.get() && super::ATIVA.get() == self.id
    }

    /// `da_vez`: a aba é a da frente. Com algo da interface por cima da página, ela continua sendo, e a
    /// volta só conta quando a página aparece, que é quando o motor solta o que segurou.
    pub fn a_vista(&self, da_vez: bool, coberta: bool) {
        if !da_vez {
            self.fora.set(true);
        } else if !coberta && self.fora.take() {
            self.volta.set(Some(Volta {
                cliques: cliques(self.id),
                quando: Instant::now(),
            }));
        }
    }

    pub fn acabou_de_voltar(&self) -> bool {
        let volta = self.volta.get();
        volta.is_some_and(|v| v.recente(cliques(self.id), Instant::now()))
    }

    /// Se este pedido é da navegação que o app acabou de recusar.
    pub fn recusou(&self, url: &str) -> bool {
        let mut recusada = self.recusada.borrow_mut();
        recusada.take_if(|u| u == url).is_some()
    }

    pub fn maquina(&self) -> Option<&str> {
        self.local.as_ref().map(|l| l.maquina.as_str())
    }

    fn falhou(&self, erro: &'static str) {
        self.erro.set(Some(erro));
        self.carregando.set(false);
        self.progresso.set(1.0);
    }

    /// O erro cobre a página de antes, que nem saiu do lugar. O histórico do motor não conta com ele.
    fn cobriu_a_anterior(&self, web: &ICoreWebView2) -> bool {
        self.erro.get().is_some()
            && self.conteudo.get() == Conteudo::Nada
            && unsafe { texto(|t| web.Source(t)) } != "about:blank"
    }

    /// Tira o erro da frente da página de antes. Falso se não há nenhuma embaixo dele.
    pub fn descobrir(&self, web: &ICoreWebView2) -> bool {
        let havia = self.cobriu_a_anterior(web);
        if havia {
            self.erro.set(None);
        }
        havia
    }

    pub fn dormiu(&self) {
        self.carregando.set(false);
        self.progresso.set(1.0);
        self.som.set(false);
    }

    /// O endereço da barra. Uma página que não abriu ainda responde o endereço da anterior.
    pub fn url(&self, web: Option<&ICoreWebView2>) -> String {
        let url = web.map(|w| unsafe { texto(|t| w.Source(t)) });
        match url.as_deref() {
            None | Some("" | "about:blank") => self.indo.borrow().clone(),
            Some(_) if self.erro.get().is_some() => self.indo.borrow().clone(),
            Some(url) => url.to_owned(),
        }
    }

    pub fn pagina(&self, web: Option<&ICoreWebView2>) -> Value {
        let url = self.url(web);
        let erro = self.erro.get();
        // Uma aba que acaba de acordar ainda está vazia, e segue com o título de antes.
        let web_pronto = web.filter(|w| unsafe { texto(|t| w.Source(t)) } != "about:blank");
        let titulo = match web_pronto {
            _ if erro.is_some() => String::new(),
            Some(web) => regras::cortar(unsafe { texto(|t| web.DocumentTitle(t)) }, MAXIMO_TITULO),
            None => self.titulo.borrow().clone(),
        };
        let (volta, avanca) = web.map_or((false, false), |w| unsafe {
            let volta = sim(|s| w.CanGoBack(s)) || self.cobriu_a_anterior(w);
            (volta, sim(|s| w.CanGoForward(s)))
        });
        let mut pagina = json!({
            "tipo": "pagina",
            "aba": self.id,
            "url": url,
            "titulo": titulo,
            "podeVoltar": volta || !self.antes.borrow().is_empty(),
            "podeAvancar": avanca || !self.adiante.borrow().is_empty(),
            "carregando": self.carregando.get(),
            "progresso": self.progresso.get(),
            "segura": erro.is_none() && regras::origem(&url).starts_with("https://"),
            "anonima": self.anonima,
            "som": self.som.get(),
        });
        if let (Some(erro), false) = (erro, self.carregando.get()) {
            pagina["erro"] = erro.into();
        }
        pagina
    }

    fn andou(&self, progresso: f64) {
        self.progresso.set(self.progresso.get().max(progresso));
    }
}

/// O motor conta os pedidos sem a parte do `#`.
pub fn sem_ponto(url: &str) -> &str {
    url.split('#').next().unwrap_or_default()
}

/// O que um site não pode repetir sem parar.
pub struct Freios {
    aba: u32,
    janela: Freio,
    outro_programa: Freio,
    aviso: Freio,
    baixa: Freio,
}

impl Freios {
    fn novos(aba: u32) -> Self {
        // O motor aceita como clique o que aconteceu até 5 segundos antes. Seis passam disso.
        let (curto, longo) = (Duration::from_secs(6), Duration::from_secs(60));
        Self {
            aba,
            janela: Freio::novo(1, curto),
            outro_programa: Freio::novo(1, curto),
            aviso: Freio::novo(3, longo),
            baixa: Freio::novo(10, longo),
        }
    }

    pub fn janela(&mut self) -> bool {
        self.janela.passa(cliques(self.aba), Instant::now())
    }
    pub fn outro_programa(&mut self) -> bool {
        self.outro_programa.passa(cliques(self.aba), Instant::now())
    }
    pub fn aviso(&mut self) -> bool {
        self.aviso.passa(cliques(self.aba), Instant::now())
    }
    pub fn baixa(&mut self) -> bool {
        self.baixa.passa(cliques(self.aba), Instant::now())
    }
}

thread_local! {
    /// Quantas vezes a pessoa clicou na página de cada aba.
    static CLIQUES: RefCell<BTreeMap<u32, u32>> = RefCell::default();
    static TECLADO: RefCell<Teclado> = RefCell::default();
}

/// Muda quando a pessoa clica nesta página. O WebView2 diz se houve um clique, mas não se é o mesmo de
/// antes. O teclado não passa pela janela: Enter e espaço contam se ainda estão apertados.
fn cliques(aba: u32) -> u32 {
    let teclas = TECLADO.with_borrow_mut(|t| t.ver(tecla_apertada()));
    let na_janela = CLIQUES.with_borrow(|c| c.get(&aba).copied().unwrap_or(0));
    na_janela.wrapping_add(teclas)
}

/// A tecla que está apertada foi usada na interface, não na página.
pub fn esquecer_tecla() {
    TECLADO.with_borrow_mut(|t| t.esquecer(tecla_apertada()));
}

fn tecla_apertada() -> bool {
    [VK_RETURN, VK_SPACE]
        .into_iter()
        .any(|tecla| unsafe { GetAsyncKeyState(tecla.0.into()) } < 0)
}

/// Ouve a janela que o wry põe em volta da do motor.
pub fn ouvir_janela(id: u32, web: &WebView) -> windows::core::Result<()> {
    let controle = web.controller();
    let mut janela = HWND::default();
    unsafe {
        controle.ParentWindow(&mut janela)?;
        let controle = Box::into_raw(Box::new(controle));
        SetWindowSubclass(
            janela,
            Some(janela_da_pagina),
            id as usize,
            controle as usize,
        )
        .ok()
        .inspect_err(|_| drop(Box::from_raw(controle)))
    }
}

unsafe extern "system" fn janela_da_pagina(
    janela: HWND,
    aviso: u32,
    w: WPARAM,
    l: LPARAM,
    aba: usize,
    controle: usize,
) -> LRESULT {
    let controle = controle as *mut ICoreWebView2Controller;
    match aviso {
        // O Windows avisa a janela de fora quando a pessoa aperta o mouse ou o dedo na de dentro. Um
        // clique que a página inventa não passa por aqui.
        WM_PARENTNOTIFY if regras::e_clique(w.0) => {
            CLIQUES.with_borrow_mut(|c| {
                let conta = c.entry(aba as u32).or_default();
                *conta = conta.wrapping_add(1);
            });
        }
        // O motor pede para fechar a aba que só serviu para baixar, e o wry destrói esta janela na hora.
        // O WebView iria junto, e o fim da baixa nunca chegaria. Escondido na janela do app, ele chega.
        WM_DESTROY if baixas::andando(aba as u32) => unsafe {
            let _ = (*controle).SetIsVisible(false);
            let _ = GetParent(janela).and_then(|app| (*controle).SetParentWindow(app));
        },
        WM_NCDESTROY => unsafe {
            let _ = RemoveWindowSubclass(janela, Some(janela_da_pagina), aba);
            drop(Box::from_raw(controle));
        },
        _ => {}
    }
    unsafe { DefSubclassProc(janela, aviso, w, l) }
}

impl<R: Runtime> Tarefa<R> {
    pub(super) fn ouvir_eventos(
        &self,
        web: &ICoreWebView2,
        visita: &Rc<Visita>,
    ) -> windows::core::Result<()> {
        let par = || (self.copia(), visita.clone());
        let mut ficha = 0;

        let (t, v) = par();
        let comecou =
            NavigationStartingEventHandler::create(Box::new(move |web, e| match (web, e) {
                (Some(web), Some(e)) => t.comecou(&web, &v, &e),
                _ => Ok(()),
            }));
        let (t, v) = par();
        let mudou = SourceChangedEventHandler::create(Box::new(move |_, _| {
            t.marcar(&v);
            Ok(())
        }));
        let (t, v) = par();
        let conteudo = ContentLoadingEventHandler::create(Box::new(move |web, e| {
            if let (Some(web), Some(e)) = (web, e) {
                t.chegou(&web, &v, &e);
            }
            Ok(())
        }));
        let (t, v) = par();
        let historico = HistoryChangedEventHandler::create(Box::new(move |web, _| {
            if let Some(web) = web {
                // A página nova corta o que vinha adiante, como em qualquer navegador.
                if unsafe { sim(|s| web.CanGoBack(s)) || sim(|s| web.CanGoForward(s)) } {
                    v.adiante.borrow_mut().clear();
                }
                t.marcar(&v);
            }
            Ok(())
        }));
        let (t, v) = par();
        let titulo = DocumentTitleChangedEventHandler::create(Box::new(move |_, _| {
            t.marcar(&v);
            Ok(())
        }));
        let (t, v) = par();
        let terminou = NavigationCompletedEventHandler::create(Box::new(move |web, e| {
            if let (Some(web), Some(e)) = (web, e) {
                t.terminou(&web, &v, &e);
            }
            Ok(())
        }));
        let (t, v) = par();
        let janela_nova =
            NewWindowRequestedEventHandler::create(Box::new(move |web, e| match (web, e) {
                (Some(web), Some(e)) => t.janela_nova(&web, &v, &e),
                _ => Ok(()),
            }));
        let (t, v) = par();
        // O wry também ouve este evento e destrói a janela filha. Falta tirar a aba da lista.
        let fechou = WindowCloseRequestedEventHandler::create(Box::new(move |web, _| {
            let id = v.id;
            // Se `janela_da_pagina` não salvou o WebView, ninguém mais diria como a baixa acabou.
            if web.is_none_or(|web| unsafe { web.BrowserProcessId(&mut 0) }.is_err()) {
                t.depois(move |t| t.perder_baixas(&[id]));
            }
            if !v.morta.get() {
                t.depois(move |t| {
                    t.fechar(&[id]);
                });
            }
            Ok(())
        }));
        let (t, v) = par();
        let dialogo = ScriptDialogOpeningEventHandler::create(Box::new(move |_, e| {
            e.map_or(Ok(()), |e| t.dialogo(&v, e))
        }));
        let (t, v) = par();
        let permissao = PermissionRequestedEventHandler::create(Box::new(move |_, e| {
            e.map_or(Ok(()), |e| t.permissao(&v, e))
        }));
        unsafe {
            web.add_NavigationStarting(&comecou, &mut ficha)?;
            web.add_SourceChanged(&mudou, &mut ficha)?;
            web.add_ContentLoading(&conteudo, &mut ficha)?;
            web.add_HistoryChanged(&historico, &mut ficha)?;
            web.add_DocumentTitleChanged(&titulo, &mut ficha)?;
            web.add_NavigationCompleted(&terminou, &mut ficha)?;
            web.add_NewWindowRequested(&janela_nova, &mut ficha)?;
            web.add_WindowCloseRequested(&fechou, &mut ficha)?;
            web.add_ScriptDialogOpening(&dialogo, &mut ficha)?;
            web.add_PermissionRequested(&permissao, &mut ficha)?;
        }

        let (t, v) = par();
        let andou = DOMContentLoadedEventHandler::create(Box::new(move |_, _| {
            v.andou(0.7);
            t.marcar(&v);
            Ok(())
        }));
        let (t, v) = par();
        let baixa = DownloadStartingEventHandler::create(Box::new(move |_, e| {
            e.map_or(Ok(()), |e| t.baixar(&v, &e))
        }));
        let (_, v) = par();
        // Certificado inválido nunca abre. Sem esta resposta, o motor ofereceria "continuar". O fim da
        // navegação chega sem dizer o motivo, e o endereço pode ser só o de uma figura da página.
        let certificado =
            ServerCertificateErrorDetectedEventHandler::create(Box::new(move |_, e| {
                let Some(e) = e else { return Ok(()) };
                if v.carregando.get()
                    && sem_ponto(&v.indo.borrow()) == unsafe { texto(|t| e.RequestUri(t)) }
                {
                    v.certificado_ruim.set(true);
                }
                unsafe { e.SetAction(COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_CANCEL) }
            }));
        unsafe {
            web.cast::<ICoreWebView2_2>()?
                .add_DOMContentLoaded(&andou, &mut ficha)?;
            web.cast::<ICoreWebView2_4>()?
                .add_DownloadStarting(&baixa, &mut ficha)?;
            web.cast::<ICoreWebView2_14>()?
                .add_ServerCertificateErrorDetected(&certificado, &mut ficha)?;
        }

        // Daqui para baixo, um WebView2 antigo pode não ter. Sem eles a aba funciona, só com menos.
        if let Ok(web) = web.cast::<ICoreWebView2_8>() {
            let (t, v) = par();
            let som = IsDocumentPlayingAudioChangedEventHandler::create(Box::new(move |web, _| {
                if let Some(web) = web.and_then(|w| w.cast::<ICoreWebView2_8>().ok()) {
                    v.som.set(unsafe { sim(|s| web.IsDocumentPlayingAudio(s)) });
                    t.marcar(&v);
                }
                Ok(())
            }));
            unsafe { web.add_IsDocumentPlayingAudioChanged(&som, &mut ficha)? };
        }
        if let Ok(web) = web.cast::<ICoreWebView2_15>() {
            let (t, v) = par();
            let icone = FaviconChangedEventHandler::create(Box::new(move |_, _| {
                t.marcar_icone(&v);
                Ok(())
            }));
            unsafe { web.add_FaviconChanged(&icone, &mut ficha)? };
        }
        if let Ok(web) = web.cast::<ICoreWebView2_18>() {
            // O filtro de navegação não vê iframes, que abririam `mailto:` ou `ms-*:` no sistema.
            let (t, v) = par();
            let externo = LaunchingExternalUriSchemeEventHandler::create(Box::new(move |_, e| {
                let Some(e) = e else { return Ok(()) };
                unsafe { e.SetCancel(true)? };
                if unsafe { sim(|s| e.IsUserInitiated(s)) }
                    && let Some(link) = regras::externo(&unsafe { texto(|t| e.Uri(t)) })
                {
                    let origem = unsafe { texto(|t| e.InitiatingOrigin(t)) };
                    t.pedir_externo(&v, link, &origem);
                }
                Ok(())
            }));
            unsafe { web.add_LaunchingExternalUriScheme(&externo, &mut ficha)? };
        }
        if let Ok(web) = web.cast::<ICoreWebView2_26>() {
            // Pela extensão, o motor pararia a baixa à espera de um "Manter" que nunca aparece no app.
            // Só esta pergunta sai: o arquivo continua marcado como da internet.
            let extensao = SaveFileSecurityCheckStartingEventHandler::create(Box::new(|_, e| {
                let Some(e) = e else { return Ok(()) };
                let nosso = baixas::andando_para(&unsafe { texto(|t| e.FilePath(t)) });
                unsafe { e.SetSuppressDefaultPolicy(nosso) }
            }));
            unsafe { web.add_SaveFileSecurityCheckStarting(&extensao, &mut ficha)? };
        }
        if let Ok(web) = web.cast::<ICoreWebView2_27>() {
            // Mostrar a tela do computador não está entre as permissões desta fase.
            let tela = ScreenCaptureStartingEventHandler::create(Box::new(|_, e| {
                e.map_or(Ok(()), |e| unsafe { e.SetCancel(true) })
            }));
            unsafe { web.add_ScreenCaptureStarting(&tela, &mut ficha)? };
        }
        Ok(())
    }

    pub(super) fn ouvir_queda(&self, id: u32, web: &ICoreWebView2) -> windows::core::Result<()> {
        let tarefa = self.copia();
        let queda = ProcessFailedEventHandler::create(Box::new(move |_, falha| {
            let Some(falha) = falha else { return Ok(()) };
            let qual = unsafe { valor(|q| falha.ProcessFailedKind(q)) };
            // Página lenta, iframe, vídeo e outros auxiliares o WebView2 recupera sozinho.
            let navegador = qual == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;
            if navegador || qual == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED {
                tarefa.depois(move |t| t.caiu(id, navegador));
            }
            Ok(())
        }));
        unsafe { web.add_ProcessFailed(&queda, &mut 0) }
    }

    /// Uma página que muda sem parar gera milhares de eventos. Vai um aviso só para cada punhado.
    fn marcar(&self, visita: &Visita) {
        if !visita.morta.get() && !visita.marcada.replace(true) {
            let id = visita.id;
            self.depois_de(Duration::from_millis(40), move |t| t.avisar_pagina(id));
        }
    }

    fn comecou(
        &self,
        web: &ICoreWebView2,
        visita: &Rc<Visita>,
        e: &ICoreWebView2NavigationStartingEventArgs,
    ) -> windows::core::Result<()> {
        let url = unsafe { texto(|t| e.Uri(t)) };
        let prova = cfg!(feature = "prova") && url.starts_with("edge://crash");
        let destino = match visita.documento.as_deref() == Some(sem_ponto(&url)) {
            true => Destino::Aqui,
            false => regras::destino(&url, visita.maquina()),
        };
        if destino != Destino::Aqui && !prova {
            unsafe { e.SetCancel(true)? };
            visita.recusada.replace(Some(sem_ponto(&url).to_owned()));
            // Sair da página para outra aba ou outro programa, só com clique.
            let clicou = unsafe { sim(|s| e.IsUserInitiated(s)) };
            let pagina = unsafe { texto(|t| web.Source(t)) };
            match destino {
                Destino::AbaComum if clicou => {
                    self.abrir_ao_lado(visita, url, false);
                }
                Destino::OutroPrograma(link) if clicou => {
                    self.pedir_externo(visita, link, &pagina);
                }
                // Ao lado, e não no lugar: o documento some junto com a página que o criou.
                Destino::Nenhum
                    if clicou && regras::documento_proprio(&url, &pagina, visita.maquina()) =>
                {
                    self.abrir_ao_lado(visita, url, true);
                }
                // O arquivo local de outra aba, a interface, ou um documento que a pessoa não pediu:
                // aqui este endereço não existe.
                Destino::Nenhum
                    if ["http", "blob:"].iter().any(|e| url.starts_with(e))
                        && !visita.morta.get() =>
                {
                    visita.indo.replace(url);
                    visita.conteudo.set(Conteudo::Nada);
                    visita.falhou("nao_encontrado");
                    self.marcar(visita);
                }
                _ => {}
            }
            return Ok(());
        }
        if visita.morta.get() {
            return Ok(());
        }
        self.cancelar_pedidos(visita.id);
        visita
            .navegacao
            .set(unsafe { valor(|n| e.NavigationId(n)) });
        visita.indo.replace(url);
        visita.conteudo.set(Conteudo::Nada);
        visita.certificado_ruim.set(false);
        visita.carregando.set(true);
        visita.progresso.set(0.1);
        self.marcar(visita);
        Ok(())
    }

    fn chegou(
        &self,
        web: &ICoreWebView2,
        visita: &Visita,
        e: &ICoreWebView2ContentLoadingEventArgs,
    ) {
        // Só aqui o documento é outro. Um `#` novo na mesma página não encerra a espera. Se a aba está
        // atrás, `mostrar` marca `fora` de novo logo a seguir.
        visita.fora.set(false);
        visita.volta.set(None);
        visita.lugar.take();
        let (erro, vazia) = unsafe {
            (
                sim(|s| e.IsErrorPage(s)),
                texto(|t| web.Source(t)) == "about:blank",
            )
        };
        if erro {
            visita.conteudo.set(Conteudo::Erro);
        } else {
            visita.conteudo.set(Conteudo::Pagina);
            visita.erro.set(None);
            if !vazia {
                visita.mostrou.set(true);
            }
        }
        visita.andou(0.4);
        self.marcar(visita);
        let id = visita.id;
        self.depois(move |t| t.pagina_nova(id));
    }

    fn terminou(
        &self,
        web: &ICoreWebView2,
        visita: &Visita,
        e: &ICoreWebView2NavigationCompletedEventArgs,
    ) {
        // O fim de uma navegação que outra já substituiu.
        if unsafe { valor(|n| e.NavigationId(n)) } != visita.navegacao.get() {
            return;
        }
        visita.carregando.set(false);
        visita.progresso.set(1.0);
        // Uma página que volta inteira do histórico não passa por `chegou`.
        let id = visita.id;
        self.depois(move |t| t.ouvir_rolagem(id));
        if unsafe { !sim(|s| e.IsSuccess(s)) } {
            let status = unsafe { valor(|s| e.WebErrorStatus(s)) };
            let http = e
                .cast::<ICoreWebView2NavigationCompletedEventArgs2>()
                .map_or(0, |e| unsafe { valor(|c| e.HttpStatusCode(c)) });
            let erro = match visita.certificado_ruim.get() {
                true => Some("certificado"),
                false => regras::defeito(status.0, visita.conteudo.get(), http),
            };
            if let Some(erro) = erro {
                visita.falhou(erro);
            }
        }
        if let Some((x, y)) = visita.rolagem.take() {
            let js = format!("scrollTo({{left:{x},top:{y},behavior:'instant'}})");
            let _ = unsafe { web.ExecuteScript(&HSTRING::from(js), None) };
        }
        self.marcar(visita);
    }

    fn janela_nova(
        &self,
        web: &ICoreWebView2,
        visita: &Rc<Visita>,
        e: &ICoreWebView2NewWindowRequestedEventArgs,
    ) -> windows::core::Result<()> {
        // Tratado e sem janela para mostrar: a página nunca ganha uma janela solta.
        unsafe { e.SetHandled(true)? };
        let (clicou, url) = unsafe { (sim(|s| e.IsUserInitiated(s)), texto(|t| e.Uri(t))) };
        if !clicou || !visita.na_frente() || url == "about:blank" {
            return Ok(());
        }
        match regras::destino(&url, visita.maquina()) {
            Destino::Aqui if visita.local.is_some() => {
                let id = visita.id;
                self.depois(move |t| {
                    let _ = t.navegar(id, &url);
                });
            }
            Destino::Aqui | Destino::AbaComum => {
                self.abrir_ao_lado(visita, url, false);
            }
            Destino::OutroPrograma(link) => {
                let origem = unsafe { texto(|t| web.Source(t)) };
                self.pedir_externo(visita, link, &origem);
            }
            Destino::Nenhum if url.starts_with("blob:") => {
                // Quem pediu pode ser um quadro da página.
                let quem = e
                    .cast::<ICoreWebView2NewWindowRequestedEventArgs3>()
                    .and_then(|e| unsafe { e.OriginalSourceFrameInfo() })
                    .map(|quadro| unsafe { texto(|t| quadro.Source(t)) })
                    .unwrap_or_default();
                let proprio = regras::documento_proprio(&url, &quem, visita.maquina());
                // Sem ser o dono, a aba nova só mostra o erro.
                if self.abrir_ao_lado(visita, url, proprio) && proprio {
                    // Muito site apaga o documento logo depois de abrir. O script dele espera um pouco.
                    let espera = unsafe { e.GetDeferral()? };
                    visita.paradas.borrow_mut().push(espera);
                }
            }
            Destino::Nenhum => {}
        }
        Ok(())
    }

    /// No máximo uma aba para cada clique, e só para a página que está na tela. Falso se não vai abrir.
    fn abrir_ao_lado(&self, visita: &Visita, url: String, documento: bool) -> bool {
        if !visita.na_frente() || !visita.freios.borrow_mut().janela() {
            return false;
        }
        let (abridora, anonima) = (visita.id, visita.anonima);
        self.depois(move |t| {
            // Se a pessoa já foi para outra aba, esta não toma a tela.
            let fundo = super::ATIVA.get() != abridora;
            if let Some(quem) = t.visita(abridora) {
                let nova = Nova {
                    anonima,
                    fundo,
                    abridora,
                    // O documento de um HTML do computador segue preso às regras dele.
                    local: quem.local.clone().filter(|_| documento),
                    documento,
                };
                let _ = t.criar(&url, nova);
                for espera in quem.paradas.take() {
                    let _ = unsafe { espera.Complete() };
                }
            }
        });
        true
    }

    /// Um site pode trocar de ícone várias vezes por segundo.
    fn marcar_icone(&self, visita: &Visita) {
        if !visita.morta.get() && !visita.icone_marcado.replace(true) {
            let id = visita.id;
            self.depois_de(Duration::from_millis(300), move |t| {
                let _ = t.buscar_icone(id);
            });
        }
    }

    fn buscar_icone(&self, id: u32) -> Resultado<()> {
        let (web, visita) = self.aba(id)?;
        visita.icone_marcado.set(false);
        let Some(web) = web else { return Ok(()) };
        let web = web.cast::<ICoreWebView2_15>().map_err(interno)?;
        if unsafe { texto(|t| web.FaviconUri(t)) }.is_empty() {
            return Ok(());
        }
        let tarefa = self.copia();
        let pronto = GetFaviconCompletedHandler::create(Box::new(move |r, imagem| {
            r?;
            let Some(imagem) = imagem else { return Ok(()) };
            let imagem = casca::ler(&imagem)?;
            async_runtime::spawn_blocking(move || {
                let formato = casca::Formato::Png;
                if let Ok(menor) = casca::reduzir(&imagem, LADO_DO_ICONE, formato) {
                    let dados = format!("data:image/png;base64,{}", BASE64_STANDARD.encode(menor));
                    tarefa.avisar(json!({ "tipo": "icone", "aba": id, "dados": dados }));
                }
            });
            Ok(())
        }));
        unsafe { web.GetFavicon(COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG, &pronto) }.map_err(interno)
    }
}

/// Fecha os caminhos que o WebView2 oferece para a página falar com o programa, e troca as janelas
/// dele pelas da interface. Os diálogos só mudam para o documento seguinte: vem antes de navegar.
pub fn trancar(web: &WebView) -> Resultado<()> {
    unsafe {
        let s = web.webview().Settings().map_err(interno)?;
        s.SetIsWebMessageEnabled(false).map_err(interno)?;
        s.SetAreHostObjectsAllowed(false).map_err(interno)?;
        s.SetAreDefaultScriptDialogsEnabled(false)
            .map_err(interno)?;
        s.SetIsBuiltInErrorPageEnabled(false).map_err(interno)
    }
}
