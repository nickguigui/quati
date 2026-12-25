//! O que o WebView2 conta de cada página, e o que sai disso para a interface.
//!
//! Os eventos chegam no meio de outras chamadas, até com o `PALCO` emprestado. Aqui dentro só vale
//! mexer na `Visita`, avisar a interface ou marcar trabalho com `depois`.

use super::{Nova, Tarefa, casca, interno, local::Local, regras, sim, texto, valor};
use crate::Resultado;
use base64::{Engine, prelude::BASE64_STANDARD};
use regras::{Conteudo, Destino, Freio};
use serde_json::{Value, json};
use std::{
    cell::{Cell, RefCell},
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
        ICoreWebView2_27, ICoreWebView2ContentLoadingEventArgs,
        ICoreWebView2NavigationCompletedEventArgs, ICoreWebView2NavigationCompletedEventArgs2,
        ICoreWebView2NavigationStartingEventArgs, ICoreWebView2NewWindowRequestedEventArgs,
    },
    NavigationCompletedEventHandler, NavigationStartingEventHandler,
    NewWindowRequestedEventHandler, PermissionRequestedEventHandler, ProcessFailedEventHandler,
    ScreenCaptureStartingEventHandler, ScriptDialogOpeningEventHandler,
    ServerCertificateErrorDetectedEventHandler, SourceChangedEventHandler,
    WindowCloseRequestedEventHandler,
};
use windows::{
    Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON, VK_RETURN, VK_SPACE,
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
    /// Já há um aviso `pagina` marcado para sair.
    pub marcada: Cell<bool>,
    icone_marcado: Cell<bool>,
    navegacao: Cell<u64>,
    carregando: Cell<bool>,
    progresso: Cell<f64>,
    conteudo: Cell<Conteudo>,
}

impl Visita {
    pub fn nova(id: u32, anonima: bool, local: Option<Rc<Local>>, url: &str) -> Self {
        Self {
            id,
            anonima,
            local,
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
            freios: RefCell::default(),
            marcada: Cell::default(),
            icone_marcado: Cell::default(),
            navegacao: Cell::default(),
            carregando: Cell::new(true),
            progresso: Cell::new(0.1),
            conteudo: Cell::default(),
        }
    }

    pub fn na_frente(&self) -> bool {
        !self.morta.get() && super::ATIVA.get() == self.id
    }

    pub fn maquina(&self) -> Option<&str> {
        self.local.as_ref().map(|l| l.maquina.as_str())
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
            (sim(|s| w.CanGoBack(s)), sim(|s| w.CanGoForward(s)))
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
            "segura": erro.is_none() && url.starts_with("https://"),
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

/// O que um site não pode repetir sem parar.
pub struct Freios {
    janela: Freio,
    outro_programa: Freio,
    aviso: Freio,
    baixa: Freio,
}

impl Default for Freios {
    fn default() -> Self {
        // O motor aceita como clique o que aconteceu até 5 segundos antes. Seis passam disso.
        let (curto, longo) = (Duration::from_secs(6), Duration::from_secs(60));
        Self {
            janela: Freio::novo(1, curto),
            outro_programa: Freio::novo(1, curto),
            aviso: Freio::novo(3, longo),
            baixa: Freio::novo(10, longo),
        }
    }
}

impl Freios {
    pub fn janela(&mut self) -> bool {
        self.janela.passa(cliques(), Instant::now())
    }
    pub fn outro_programa(&mut self) -> bool {
        self.outro_programa.passa(cliques(), Instant::now())
    }
    pub fn aviso(&mut self) -> bool {
        self.aviso.passa(cliques(), Instant::now())
    }
    pub fn baixa(&mut self) -> bool {
        self.baixa.passa(cliques(), Instant::now())
    }
}

thread_local! {
    static CLIQUES: Cell<u32> = const { Cell::new(0) };
}

/// Quantas vezes a pessoa apertou algo que conta como clique. O WebView2 diz se houve um clique, mas
/// não se é o mesmo de antes; o Windows diz se a tecla desceu desde a última pergunta.
fn cliques() -> u32 {
    if desceu_algo() {
        CLIQUES.set(CLIQUES.get().wrapping_add(1));
    }
    CLIQUES.get()
}

/// O clique foi na interface, não na página.
pub fn esquecer_cliques() {
    desceu_algo();
}

fn desceu_algo() -> bool {
    // Sem parar na primeira: perguntar também zera a resposta de cada tecla.
    [VK_LBUTTON, VK_MBUTTON, VK_RBUTTON, VK_RETURN, VK_SPACE]
        .into_iter()
        .filter(|tecla| unsafe { GetAsyncKeyState(tecla.0.into()) } & 1 != 0)
        .count()
        > 0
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
        let fechou = WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
            if !v.morta.get() {
                let id = v.id;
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
        // Certificado inválido nunca abre. Sem esta resposta, o motor ofereceria "continuar".
        let certificado = ServerCertificateErrorDetectedEventHandler::create(Box::new(|_, e| {
            e.map_or(Ok(()), |e| unsafe {
                e.SetAction(COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_CANCEL)
            })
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
        let destino = regras::destino(&url, visita.maquina());
        if destino != Destino::Aqui && !prova {
            unsafe { e.SetCancel(true)? };
            // Sair da página para outra aba ou outro programa, só com clique.
            let clicou = unsafe { sim(|s| e.IsUserInitiated(s)) };
            match destino {
                Destino::AbaComum if clicou => self.abrir_ao_lado(visita, url),
                Destino::OutroPrograma(link) if clicou => {
                    let origem = unsafe { texto(|t| web.Source(t)) };
                    self.pedir_externo(visita, link, &origem);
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
        if unsafe { !sim(|s| e.IsSuccess(s)) } {
            let status = unsafe { valor(|s| e.WebErrorStatus(s)) };
            let http = e
                .cast::<ICoreWebView2NavigationCompletedEventArgs2>()
                .map_or(0, |e| unsafe { valor(|c| e.HttpStatusCode(c)) });
            if let Some(erro) = regras::defeito(status.0, visita.conteudo.get(), http) {
                visita.erro.set(Some(erro));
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
            Destino::Aqui | Destino::AbaComum => self.abrir_ao_lado(visita, url),
            Destino::OutroPrograma(link) => {
                let origem = unsafe { texto(|t| web.Source(t)) };
                self.pedir_externo(visita, link, &origem);
            }
            Destino::Nenhum => {}
        }
        Ok(())
    }

    /// No máximo uma aba para cada clique, e só para a página que está na tela.
    fn abrir_ao_lado(&self, visita: &Visita, url: String) {
        if !visita.na_frente() || !visita.freios.borrow_mut().janela() {
            return;
        }
        let (abridora, anonima) = (visita.id, visita.anonima);
        self.depois(move |t| {
            // Se a pessoa já foi para outra aba, esta não toma a tela.
            let fundo = super::ATIVA.get() != abridora;
            if t.visita(abridora).is_some() {
                let nova = Nova {
                    anonima,
                    fundo,
                    abridora,
                    local: None,
                };
                let _ = t.criar(&url, nova);
            }
        });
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
