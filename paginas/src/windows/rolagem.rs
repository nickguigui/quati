//! A barra que some ao rolar. O WebView2 não conta a rolagem a ninguém, então `rolagem.js` escuta de um
//! mundo separado, ao lado da página, e fica com uma pergunta em aberto até o sentido mudar.
//!
//! Nenhuma parte da inspeção fica ligada: há sites que percebem isso e tratam a pessoa como robô. E a
//! resposta continua sendo dado de fora: vale uma de três palavras, só da aba da frente.

use super::{Tarefa, palco};
use crate::regras;
use serde_json::{Value, json};
use tauri::Runtime;
use webview2_com::{
    CallDevToolsProtocolMethodCompletedHandler, Microsoft::Web::WebView2::Win32::ICoreWebView2,
};
use windows::{
    Win32::UI::WindowsAndMessaging::{
        SPI_GETSCREENREADER, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS, SystemParametersInfoW,
    },
    core::{BOOL, HSTRING, PCWSTR, w},
};

const PROGRAMA: &str = include_str!("rolagem.js");

impl<R: Runtime> Tarefa<R> {
    /// Liga ou desliga em todas as abas. Desligada, nada roda ao lado de página nenhuma.
    pub(super) fn escutar_rolagem(&self, sim: bool) {
        let ids: Vec<u32> = palco(|p| {
            p.escondeu = false;
            if std::mem::replace(&mut p.ouve_rolagem, sim) == sim {
                return Vec::new();
            }
            p.vivas().map(|a| a.visita.id).collect()
        });
        for id in ids {
            match sim {
                true => self.ouvir_rolagem(id),
                false => self.rodar(id, "qoto.parar()", |_, _| {}),
            }
        }
    }

    /// Uma página nova chegou à aba.
    pub(super) fn pagina_nova(&self, id: u32) {
        let voltar = palco(|p| p.ativa == id && std::mem::take(&mut p.escondeu));
        if voltar {
            self.avisar(json!({ "tipo": "rolagem", "aba": id, "sentido": "cima" }));
        }
        self.ouvir_rolagem(id);
    }

    /// Pode rodar de novo na mesma página: ela continua com um ouvinte só.
    pub(super) fn ouvir_rolagem(&self, id: u32) {
        if !palco(|p| p.ouve_rolagem) {
            return;
        }
        let Ok((Some(web), visita)) = self.aba(id) else {
            return;
        };
        // Até o mundo novo existir, o velho não responde por esta página.
        visita.mundo.set(0);
        let (t, w_) = (self.copia(), web.clone());
        perguntar(&web, w!("Page.getFrameTree"), &json!({}), move |r| {
            let quadro = &r["frameTree"]["frame"]["id"];
            let mundo = json!({ "frameId": quadro, "worldName": "qoto" });
            perguntar(&w_, w!("Page.createIsolatedWorld"), &mundo, move |r| {
                let mundo = r["executionContextId"].as_i64().unwrap_or(0);
                visita.mundo.set(mundo);
                t.depois(move |t| {
                    t.rodar(id, PROGRAMA, |_, _| {});
                    t.esquecer_rolagem(id);
                    t.esperar_rolagem(id);
                });
            });
        });
    }

    /// A barra voltou, ou a aba é outra: o próximo sentido conta de novo.
    pub(super) fn recomecar_rolagem(&self) {
        let ativa = palco(|p| {
            p.escondeu = false;
            p.ativa
        });
        self.esquecer_rolagem(ativa);
    }

    fn esquecer_rolagem(&self, id: u32) {
        let escala = self.janela.scale_factor().unwrap_or(1.0);
        let barras = palco(|p| p.cima + p.baixo) * escala;
        self.rodar(id, &format!("qoto.esquecer({barras})"), |_, _| {});
    }

    fn esperar_rolagem(&self, id: u32) {
        self.rodar(id, "qoto.proximo()", move |t, r| {
            // Página trocada, função desligada ou pedido repetido: quem vier depois pergunta de novo.
            let Some(sentido) = regras::sentido(&r) else {
                return;
            };
            t.depois(move |t| {
                let conta = palco(|p| {
                    p.ouve_rolagem
                        && p.ativa == id
                        && match sentido {
                            "baixo" => {
                                !leitor_de_tela() && !std::mem::replace(&mut p.escondeu, true)
                            }
                            "cima" => std::mem::take(&mut p.escondeu),
                            _ => {
                                p.escondeu = false;
                                true
                            }
                        }
                });
                if conta {
                    t.avisar(json!({ "tipo": "rolagem", "aba": id, "sentido": sentido }));
                }
                t.esperar_rolagem(id);
            });
        });
    }

    /// Roda no mundo separado da página que está na aba. Sem ele, não faz nada.
    fn rodar(&self, id: u32, programa: &str, depois: impl FnOnce(&Self, Value) + 'static) {
        let Ok((Some(web), visita)) = self.aba(id) else {
            return;
        };
        let mundo = visita.mundo.get();
        if mundo == 0 {
            return;
        }
        let dados = json!({
            "expression": programa,
            "contextId": mundo,
            "awaitPromise": true,
            "returnByValue": true,
        });
        let t = self.copia();
        perguntar(&web, w!("Runtime.evaluate"), &dados, move |r| depois(&t, r));
    }
}

/// Uma pergunta que falha não responde: a barra só fica parada.
fn perguntar(
    web: &ICoreWebView2,
    metodo: PCWSTR,
    dados: &Value,
    usar: impl FnOnce(Value) + 'static,
) {
    let respondeu =
        CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |r, texto: String| {
            if r.is_ok()
                && let Ok(resposta) = serde_json::from_str(&texto)
            {
                usar(resposta);
            }
            Ok(())
        }));
    let dados = HSTRING::from(dados.to_string());
    let _ = unsafe { web.CallDevToolsProtocolMethod(metodo, &dados, &respondeu) };
}

/// Quem usa leitor de tela perderia o caminho até os botões.
fn leitor_de_tela() -> bool {
    let mut ligado = BOOL::default();
    let onde = Some((&raw mut ligado).cast());
    let nada = SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0);
    unsafe { SystemParametersInfoW(SPI_GETSCREENREADER, 0, onde, nada) }.is_ok() && ligado.as_bool()
}
