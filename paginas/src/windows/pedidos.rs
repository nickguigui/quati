//! Avisos do site, permissões e links para outros programas. Quem pergunta é sempre a interface, com
//! a origem verdadeira. O site espera a resposta por um adiamento do WebView2.

use super::{Tarefa, casca, eventos::Visita, regras, texto, valor};
use serde_json::{Value, json};
use std::{cell::RefCell, collections::BTreeMap, rc::Rc, time::Duration};
use tauri::Runtime;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_PERMISSION_KIND_AUTOPLAY, COREWEBVIEW2_PERMISSION_KIND_CAMERA,
    COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
    COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS, COREWEBVIEW2_PERMISSION_STATE_ALLOW,
    COREWEBVIEW2_PERMISSION_STATE_DENY, COREWEBVIEW2_SCRIPT_DIALOG_KIND_ALERT,
    COREWEBVIEW2_SCRIPT_DIALOG_KIND_CONFIRM, COREWEBVIEW2_SCRIPT_DIALOG_KIND_PROMPT,
    ICoreWebView2Deferral, ICoreWebView2PermissionRequestedEventArgs,
    ICoreWebView2PermissionRequestedEventArgs3, ICoreWebView2ScriptDialogOpeningEventArgs,
};
use windows::core::{HSTRING, Interface};

/// O texto vem do site e pode ter megabytes.
const MAXIMO_TEXTO: usize = 4000;

type Resolver = Box<dyn FnOnce(bool, Option<String>)>;

struct Espera {
    aba: u32,
    /// Se a página fica parada até a resposta.
    trava: bool,
    resolver: Resolver,
}

/// Uma permissão pedida, com o que é preciso para responder.
struct Permissao {
    aba: u32,
    origem: String,
    camera: bool,
    pedido: ICoreWebView2PermissionRequestedEventArgs,
    adiado: ICoreWebView2Deferral,
}

impl Permissao {
    fn responder(self, sim: bool) {
        let estado = if sim {
            COREWEBVIEW2_PERMISSION_STATE_ALLOW
        } else {
            COREWEBVIEW2_PERMISSION_STATE_DENY
        };
        unsafe {
            let _ = self.pedido.SetState(estado);
            let _ = self.adiado.Complete();
        }
    }
}

#[derive(Default)]
struct Pedidos {
    ultimo: u32,
    lista: BTreeMap<u32, Espera>,
    /// Câmera e microfone chegam separados, mesmo quando o site quer os dois.
    juntando: Vec<Permissao>,
}

thread_local! {
    /// Empréstimo sempre curto: nada do WebView2 é chamado com ele na mão.
    static PEDIDOS: RefCell<Pedidos> = RefCell::default();
}

#[derive(Default)]
struct Pergunta {
    especie: &'static str,
    origem: String,
    texto: Option<String>,
    valor: Option<String>,
}

impl<R: Runtime> Tarefa<R> {
    pub(super) fn responder(&self, dados: &Value) {
        // Responder com Enter não é um clique na página: não solta freio nenhum.
        super::eventos::esquecer_tecla();
        let pedido = dados["pedido"].as_u64().unwrap_or(0) as u32;
        let espera = PEDIDOS.with_borrow_mut(|p| p.lista.remove(&pedido));
        if let Some(espera) = espera {
            let texto = dados["texto"].as_str().map(str::to_owned);
            (espera.resolver)(dados["sim"].as_bool().unwrap_or(false), texto);
        }
    }

    /// Nega tudo o que a aba ainda espera, e tira as perguntas da tela.
    pub(super) fn cancelar_pedidos(&self, aba: u32) {
        let (velhos, juntando) = PEDIDOS.with_borrow_mut(|p| {
            let (velhos, ficam): (BTreeMap<_, _>, _) = std::mem::take(&mut p.lista)
                .into_iter()
                .partition(|(_, e)| e.aba == aba);
            p.lista = ficam;
            let juntando: Vec<_> = p.juntando.extract_if(.., |j| j.aba == aba).collect();
            (velhos, juntando)
        });
        for (pedido, espera) in velhos {
            (espera.resolver)(false, None);
            self.avisar(json!({ "tipo": "pedidoCancelado", "pedido": pedido }));
        }
        for permissao in juntando {
            permissao.responder(false);
        }
    }

    pub(super) fn cancelar_todos_os_pedidos(&self) {
        let abas: Vec<u32> = PEDIDOS.with_borrow(|p| {
            let juntando = p.juntando.iter().map(|j| j.aba);
            p.lista.values().map(|e| e.aba).chain(juntando).collect()
        });
        for aba in abas {
            self.cancelar_pedidos(aba);
        }
    }

    /// Só a aba da frente pergunta, e uma coisa de cada vez. O resto é negado sem perguntar.
    fn pedir(&self, visita: &Visita, p: Pergunta, resolver: Resolver) {
        let sair = p.especie == "sairDaPagina";
        let trava = sair || matches!(p.especie, "aviso" | "confirma" | "pergunta");
        let livre = visita.na_frente()
            && self.tem_quem_ouca()
            && PEDIDOS.with_borrow(|p| p.lista.values().all(|e| e.trava != trava));
        if !livre {
            // Uma página que ninguém vê não segura a aba.
            return resolver(sair, None);
        }
        let aba = visita.id;
        let pedido = PEDIDOS.with_borrow_mut(|todos| {
            todos.ultimo += 1;
            let espera = Espera {
                aba,
                trava,
                resolver,
            };
            todos.lista.insert(todos.ultimo, espera);
            todos.ultimo
        });
        let cortar = |t| regras::cortar(t, MAXIMO_TEXTO);
        let mut aviso = json!({
            "tipo": "pedido",
            "pedido": pedido,
            "aba": aba,
            "origem": p.origem,
            "especie": p.especie,
        });
        if let Some(texto) = p.texto {
            aviso["texto"] = cortar(texto).into();
        }
        if let Some(valor) = p.valor {
            aviso["valor"] = cortar(valor).into();
        }
        self.avisar(aviso);
    }

    /// `alert`, `confirm`, `prompt` e a saída da página. Sem `Accept`, vale como cancelar.
    pub(super) fn dialogo(
        &self,
        visita: &Visita,
        pedido: ICoreWebView2ScriptDialogOpeningEventArgs,
    ) -> windows::core::Result<()> {
        let especie = match unsafe { valor(|k| pedido.Kind(k)) } {
            COREWEBVIEW2_SCRIPT_DIALOG_KIND_ALERT => "aviso",
            COREWEBVIEW2_SCRIPT_DIALOG_KIND_CONFIRM => "confirma",
            COREWEBVIEW2_SCRIPT_DIALOG_KIND_PROMPT => "pergunta",
            _ => "sairDaPagina",
        };
        let (origem, mensagem, padrao) = unsafe {
            (
                regras::origem(&texto(|t| pedido.Uri(t))),
                texto(|t| pedido.Message(t)),
                texto(|t| pedido.DefaultText(t)),
            )
        };
        if !visita.freios.borrow_mut().aviso() {
            // Quem repete demais não prende ninguém: pode sair, e o resto é cancelado.
            return match especie {
                "sairDaPagina" => unsafe { pedido.Accept() },
                _ => Ok(()),
            };
        }
        let e_pergunta = especie == "pergunta";
        let pergunta = Pergunta {
            especie,
            origem,
            // O motor não conta o que a página escreveu no aviso de saída.
            texto: (especie != "sairDaPagina").then_some(mensagem),
            valor: e_pergunta.then(|| padrao.clone()),
        };
        let adiado = unsafe { pedido.GetDeferral()? };
        self.pedir(
            visita,
            pergunta,
            Box::new(move |sim, resposta| unsafe {
                if sim {
                    if e_pergunta {
                        let resposta = HSTRING::from(resposta.unwrap_or(padrao));
                        let _ = pedido.SetResultText(&resposta);
                    }
                    let _ = pedido.Accept();
                }
                let _ = adiado.Complete();
            }),
        );
        Ok(())
    }

    pub(super) fn permissao(
        &self,
        visita: &Rc<Visita>,
        pedido: ICoreWebView2PermissionRequestedEventArgs,
    ) -> windows::core::Result<()> {
        unsafe {
            // Vale só para esta visita. Motor antigo não tem este ajuste, e guardaria a resposta:
            // ali é melhor negar.
            let passageira = pedido
                .cast::<ICoreWebView2PermissionRequestedEventArgs3>()
                .and_then(|p| p.SetSavesInProfile(false))
                .is_ok();
            let qual = valor(|k| pedido.PermissionKind(k));
            let camera = qual == COREWEBVIEW2_PERMISSION_KIND_CAMERA;
            let local = qual == COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION;
            let conhecida = camera || local || qual == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE;
            if qual == COREWEBVIEW2_PERMISSION_KIND_AUTOPLAY {
                // Negar pararia também os vídeos mudos. A regra do motor já segura os com som.
                return Ok(());
            }
            if qual == COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS {
                // Negar barraria até a baixa que a pessoa pediu. O freio de `baixar` vale para cada uma.
                return pedido.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW);
            }
            let origem = regras::origem(&texto(|t| pedido.Uri(t)));
            let segura = origem.starts_with("https://");
            if !(passageira && conhecida && segura && visita.na_frente()) {
                return pedido.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY);
            }
            // A cada vez que a página some e reaparece, o motor pede a localização de novo. A própria
            // pergunta a cobre: sem lembrar da resposta, ela voltaria sem parar.
            if local && visita.lugar.borrow().as_ref() == Some(&origem) {
                return pedido.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW);
            }
            if local && visita.acabou_de_voltar() {
                return pedido.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY);
            }
            let permissao = Permissao {
                aba: visita.id,
                origem: origem.clone(),
                camera,
                adiado: pedido.GetDeferral()?,
                pedido,
            };
            if local {
                let pergunta = Pergunta {
                    especie: "local",
                    origem,
                    ..Default::default()
                };
                let quem = visita.clone();
                let resolver = Box::new(move |sim, _| {
                    if sim {
                        quem.lugar.replace(Some(permissao.origem.clone()));
                    } else {
                        quem.fora.set(true);
                    }
                    permissao.responder(sim);
                });
                self.pedir(visita, pergunta, resolver);
                return Ok(());
            }
            PEDIDOS.with_borrow_mut(|p| p.juntando.push(permissao));
            let aba = visita.id;
            self.depois_de(Duration::from_millis(80), move |t| {
                t.camera_e_microfone(aba)
            });
            Ok(())
        }
    }

    /// Junta em uma pergunta só o que o site pediu quase ao mesmo tempo.
    fn camera_e_microfone(&self, aba: u32) {
        let mut juntas: Vec<Permissao> =
            PEDIDOS.with_borrow_mut(|p| p.juntando.extract_if(.., |j| j.aba == aba).collect());
        let Some(origem) = juntas.first().map(|j| j.origem.clone()) else {
            return;
        };
        for outra in juntas.extract_if(.., |j| j.origem != origem) {
            outra.responder(false);
        }
        let camera = juntas.iter().any(|j| j.camera);
        let microfone = juntas.iter().any(|j| !j.camera);
        let pergunta = Pergunta {
            especie: match (camera, microfone) {
                (true, true) => "cameraMicrofone",
                (true, false) => "camera",
                _ => "microfone",
            },
            origem,
            ..Default::default()
        };
        let resolver: Resolver = Box::new(move |sim, _| {
            for permissao in juntas {
                permissao.responder(sim);
            }
        });
        match self.visita(aba) {
            Some(visita) => self.pedir(&visita, pergunta, resolver),
            None => resolver(false, None),
        }
    }

    /// Nenhum outro programa abre sem a pessoa dizer que sim. `link` já passou por `regras::externo`.
    pub(super) fn pedir_externo(&self, visita: &Visita, link: String, origem: &str) {
        if !visita.na_frente() || !visita.freios.borrow_mut().outro_programa() {
            return;
        }
        let pergunta = Pergunta {
            especie: "externo",
            origem: regras::origem(origem),
            texto: Some(link.clone()),
            valor: casca::programa_de(&link),
        };
        self.pedir(
            visita,
            pergunta,
            Box::new(move |sim, _| {
                if sim {
                    casca::em_outro_fio(move || casca::abrir_externo(&link), |_| {});
                }
            }),
        );
    }
}
