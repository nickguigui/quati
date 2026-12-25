//! HTML do computador, em uma origem que só existe dentro da aba que o abriu.
//!
//! O filtro é posto só no WebView dessa aba, e o endereço termina em `.invalid`, que nunca existe na
//! internet. Assim nenhuma outra aba consegue ler a pasta, nem sabendo o endereço.

use super::{Tarefa, casca, eventos::Visita, regras, texto};
use crate::{Erro, Resultado};
use regras::Resposta;
use serde_json::Value;
use std::{
    cell::RefCell,
    collections::BTreeMap,
    path::{Path, PathBuf},
    rc::Rc,
};
use tauri::{Runtime, async_runtime};
use url::Url;
use webview2_com::{
    Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL, ICoreWebView2Deferral, ICoreWebView2Environment,
        ICoreWebView2WebResourceRequestedEventArgs,
    },
    WebResourceRequestedEventHandler,
};
use windows::core::HSTRING;
use wry::{WebView, WebViewExtWindows};

pub struct Local {
    pub maquina: String,
    raiz: PathBuf,
}

impl Local {
    /// `id` já foi conferido por quem chama o plugin. Devolve também o endereço da página inicial.
    pub fn novo(dados: &Value) -> Resultado<(Rc<Self>, String)> {
        let ler = |campo: &str| dados[campo].as_str().unwrap_or_default();
        let local = Self {
            maquina: regras::maquina_local(ler("id")),
            raiz: Path::new(ler("pasta"))
                .canonicalize()
                .map_err(|_| Erro::EnderecoRecusado)?,
        };
        let url = regras::endereco_local(&local.maquina, ler("inicio"));
        let existe = Url::parse(&url)
            .is_ok_and(|url| regras::arquivo_local(&local.raiz, url.path()).is_some());
        if existe {
            Ok((Rc::new(local), url))
        } else {
            Err(Erro::EnderecoRecusado)
        }
    }
}

/// Um pedido da página à espera da leitura do arquivo.
struct Espera {
    pedido: ICoreWebView2WebResourceRequestedEventArgs,
    adiado: ICoreWebView2Deferral,
    ambiente: ICoreWebView2Environment,
}

thread_local! {
    static ESPERAS: RefCell<(u32, BTreeMap<u32, Espera>)> = RefCell::default();
}

impl<R: Runtime> Tarefa<R> {
    pub(super) fn servir(&self, web: &WebView, visita: &Visita) -> windows::core::Result<()> {
        let Some(local) = &visita.local else {
            return Ok(());
        };
        let (nucleo, ambiente) = (web.webview(), web.environment());
        let origem = format!("https://{}", local.maquina);
        let filtro = HSTRING::from(format!("{origem}/*"));
        let raiz = local.raiz.clone();
        let tarefa = self.copia();
        let pediu = WebResourceRequestedEventHandler::create(Box::new(move |_, pedido| {
            let Some(pedido) = pedido else { return Ok(()) };
            let (url, metodo, faixa, de);
            unsafe {
                let r = pedido.Request()?;
                url = texto(|t| r.Uri(t));
                // As provas têm outro filtro neste mesmo WebView, com outro dono.
                if !url.starts_with(&format!("{origem}/")) {
                    return Ok(());
                }
                metodo = texto(|t| r.Method(t));
                let cabecalhos = r.Headers()?;
                let ler = |nome: &str| texto(|t| cabecalhos.GetHeader(&HSTRING::from(nome), t));
                (faixa, de) = (ler("Range"), ler("Origin"));
            }
            let espera = Espera {
                adiado: unsafe { pedido.GetDeferral()? },
                ambiente: ambiente.clone(),
                pedido,
            };
            let ficha = ESPERAS.with_borrow_mut(|(ultima, esperas)| {
                *ultima += 1;
                esperas.insert(*ultima, espera);
                *ultima
            });
            // Um disco lento não pode parar a janela.
            let (raiz, tarefa) = (raiz.clone(), tarefa.copia());
            let de_fora = !de.is_empty() && de != origem;
            async_runtime::spawn_blocking(move || {
                let resposta = if de_fora {
                    regras::vazia(403, "")
                } else {
                    regras::servir(&raiz, &url, &metodo, &faixa)
                };
                let app = tarefa.casa.app.clone();
                let _ = app.run_on_main_thread(move || {
                    let _ = entregar(ficha, &resposta);
                });
            });
            Ok(())
        }));
        unsafe {
            // Esta versão do filtro só pega a página principal e quadros da mesma origem.
            nucleo.AddWebResourceRequestedFilter(&filtro, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
            nucleo.add_WebResourceRequested(&pediu, &mut 0)
        }
    }
}

fn entregar(ficha: u32, resposta: &Resposta) -> windows::core::Result<()> {
    let Some(espera) = ESPERAS.with_borrow_mut(|(_, e)| e.remove(&ficha)) else {
        return Ok(());
    };
    unsafe {
        let pronta = casca::fluxo(&resposta.corpo).and_then(|corpo| {
            espera.ambiente.CreateWebResourceResponse(
                &corpo,
                resposta.codigo,
                &HSTRING::from(if resposta.codigo < 300 { "OK" } else { "Erro" }),
                &HSTRING::from(&resposta.cabecalhos),
            )
        });
        if let Ok(pronta) = pronta {
            let _ = espera.pedido.SetResponse(&pronta);
        }
        espera.adiado.Complete()
    }
}
