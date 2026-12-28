//! Downloads: sempre na pasta Downloads, com nome limpo e sem a janela do WebView2.

use super::{Tarefa, casca, eventos::Visita, regras, texto, valor};
use crate::{Erro, Resultado};
use serde_json::{Value, json};
use std::{
    cell::{Cell, RefCell},
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    time::Duration,
};
use tauri::{Manager, Runtime, async_runtime};
use webview2_com::{
    BytesReceivedChangedEventHandler,
    Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED, COREWEBVIEW2_DOWNLOAD_STATE,
        COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED, COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS,
        ICoreWebView2DownloadOperation, ICoreWebView2DownloadStartingEventArgs,
    },
    StateChangedEventHandler,
};
use windows::core::HSTRING;

/// Quantas baixas prontas dá para abrir depois.
const GUARDADAS: usize = 500;
const MAXIMO_URL: usize = 2048;

struct Baixa {
    /// Aba que a interface mostra.
    aba: u32,
    /// Aba cujo WebView está baixando: se ele fechar, a baixa para.
    dona: u32,
    nome: String,
    url: String,
    caminho: PathBuf,
    anonima: bool,
    operacao: ICoreWebView2DownloadOperation,
    marcada: bool,
}

impl Baixa {
    fn evento(&self, id: u32, estado: &str) -> Value {
        let recebido: i64 = unsafe { valor(|b| self.operacao.BytesReceived(b)) };
        let total: i64 = unsafe { valor(|b| self.operacao.TotalBytesToReceive(b)) };
        let total = match estado {
            "pronta" => recebido,
            _ if total > 0 => total,
            _ => -1,
        };
        json!({
            "tipo": "baixa",
            "id": id,
            "aba": self.aba,
            "nome": self.nome,
            "url": self.url,
            "recebido": recebido,
            "total": total,
            "estado": estado,
            "anonima": self.anonima,
        })
    }
}

thread_local! {
    /// Só as que estão andando. Empréstimo curto: os eventos também passam por aqui.
    static ANDANDO: RefCell<BTreeMap<u32, Baixa>> = RefCell::default();
    /// Prontas de aba anônima. Somem com o app.
    static ANONIMAS: RefCell<BTreeMap<u32, PathBuf>> = RefCell::default();
    static ULTIMA: Cell<u32> = const { Cell::new(0) };
    /// O app está fechando, e ninguém mais acompanha as baixas.
    static FECHANDO: Cell<bool> = const { Cell::new(false) };
}

/// O app vai fechar. O motor apaga o pedaço de cada baixa, e o que escapar sai ao abrir de novo: a nota
/// dela continua no caderno.
pub fn fechar_o_app() {
    FECHANDO.set(true);
    ANDANDO.with_borrow(|b| {
        for baixa in b.values() {
            let _ = unsafe { baixa.operacao.Cancel() };
        }
    });
}

/// Se o WebView desta aba está baixando algo.
pub fn andando(dona: u32) -> bool {
    ANDANDO.with_borrow(|b| b.values().any(|b| b.dona == dona))
}

/// Se uma baixa que passou por aqui está gravando neste arquivo.
pub fn andando_para(caminho: &str) -> bool {
    ANDANDO.with_borrow(|b| b.values().any(|b| b.caminho == Path::new(caminho)))
}

/// Nunca se repete, nem entre uma abertura do app e outra.
fn novo_id() -> u32 {
    let id = (casca::segundos() as u32).max(ULTIMA.get() + 1);
    ULTIMA.set(id);
    id
}

impl<R: Runtime> Tarefa<R> {
    pub(super) fn baixar(
        &self,
        visita: &Visita,
        e: &ICoreWebView2DownloadStartingEventArgs,
    ) -> windows::core::Result<()> {
        unsafe {
            e.SetHandled(true)?;
            if visita.morta.get() || !visita.freios.borrow_mut().baixa() {
                return e.SetCancel(true);
            }
            // O motor já escolheu um nome a partir do que o site disse. Só o nome é aproveitado.
            let nome = regras::nome_limpo(&texto(|t| e.ResultFilePath(t)));
            let Some(caminho) = self.lugar_livre(&nome) else {
                return e.SetCancel(true);
            };
            e.SetResultFilePath(&HSTRING::from(caminho.as_path()))?;

            let operacao = e.DownloadOperation()?;
            let id = novo_id();
            let t = self.copia();
            let andou = BytesReceivedChangedEventHandler::create(Box::new(move |_, _| {
                t.baixa_andou(id);
                Ok(())
            }));
            let t = self.copia();
            let mudou = StateChangedEventHandler::create(Box::new(move |_, _| {
                t.depois(move |t| t.conferir_baixa(id));
                Ok(())
            }));
            operacao.add_BytesReceivedChanged(&andou, &mut 0)?;
            operacao.add_StateChanged(&mudou, &mut 0)?;

            let mut url = texto(|t| operacao.Uri(t));
            if url.starts_with("data:") {
                url.truncate("data:".len());
            }
            let baixa = Baixa {
                aba: visita.id,
                dona: visita.id,
                nome: nome_de(&caminho),
                url: regras::cortar(url, MAXIMO_URL),
                caminho,
                anonima: visita.anonima,
                operacao,
                marcada: false,
            };
            // De uma aba anônima não fica nem o nome.
            if !baixa.anonima {
                self.casa.caderno.comecar(id, baixa.caminho.clone());
            }
            ANDANDO.with_borrow_mut(|b| b.insert(id, baixa));
            let (aba, so_baixou) = (visita.id, !visita.mostrou.get());
            self.depois(move |t| {
                if so_baixou {
                    t.fechar_janela_de_baixa(aba, id);
                }
                t.conferir_baixa(id);
            });
        }
        Ok(())
    }

    fn lugar_livre(&self, nome: &str) -> Option<PathBuf> {
        let pasta = self.casa.app.path().download_dir().ok()?;
        fs::create_dir_all(&pasta).ok()?;
        let existe = |nome: &str| {
            let caminho = pasta.join(nome);
            // Uma baixa que ainda não terminou pode não ter criado o arquivo com o nome final.
            let em_uso = ANDANDO.with_borrow(|b| {
                b.values()
                    .any(|b| b.nome.to_lowercase() == nome.to_lowercase())
            });
            em_uso || caminho.try_exists().unwrap_or(true)
        };
        regras::nome_livre(nome, existe).map(|nome| pasta.join(nome))
    }

    fn baixa_andou(&self, id: u32) {
        let marcar = ANDANDO.with_borrow_mut(|b| {
            b.get_mut(&id)
                .is_some_and(|b| !std::mem::replace(&mut b.marcada, true))
        });
        if marcar {
            self.depois_de(Duration::from_millis(250), move |t| t.conferir_baixa(id));
        }
    }

    /// Conta à interface como a baixa está. Depois de um fim, ela nunca mais muda.
    fn conferir_baixa(&self, id: u32) {
        if FECHANDO.get() {
            return;
        }
        let Some(operacao) = ANDANDO.with_borrow_mut(|b| {
            let baixa = b.get_mut(&id)?;
            baixa.marcada = false;
            Some(baixa.operacao.clone())
        }) else {
            return;
        };
        let estado: COREWEBVIEW2_DOWNLOAD_STATE = unsafe { valor(|e| operacao.State(e)) };
        match estado {
            COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS => {
                let evento = ANDANDO.with_borrow(|b| b.get(&id).map(|b| b.evento(id, "andando")));
                if let Some(evento) = evento {
                    self.avisar(evento);
                }
                let (casa, total) = (self.casa.clone(), unsafe {
                    valor(|b| operacao.TotalBytesToReceive(b))
                });
                async_runtime::spawn_blocking(move || casa.caderno.medir(id, total));
            }
            COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED => self.terminar_baixa(id, "pronta"),
            _ => {
                let motivo = unsafe { valor(|m| operacao.InterruptReason(m)) };
                let estado = match motivo {
                    COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED => "cancelada",
                    _ => "falhou",
                };
                self.terminar_baixa(id, estado);
            }
        }
    }

    fn terminar_baixa(&self, id: u32, estado: &str) {
        let Some(baixa) = ANDANDO.with_borrow_mut(|b| b.remove(&id)) else {
            return;
        };
        let evento = baixa.evento(id, estado);
        self.casa.caderno.terminar(id);
        let casa = self.casa.clone();
        async_runtime::spawn_blocking(move || casa.caderno.gravar());
        if estado == "pronta" {
            // Antes de contar à interface, que já pode pedir para abrir.
            casca::marcar_da_internet(&baixa.caminho);
            if baixa.anonima {
                ANONIMAS.with_borrow_mut(|a| a.insert(id, baixa.caminho));
            } else {
                self.guardar_lugar(id, &baixa.caminho);
            }
        } else {
            // Apaga também o pedaço que já tinha chegado.
            let _ = unsafe { baixa.operacao.Cancel() };
        }
        self.avisar(evento);
        // O motor ainda pode estar arrumando o arquivo.
        self.depois_de(Duration::from_secs(1), |t| t.soltar());
    }

    pub(super) fn cancelar_baixa(&self, id: u32) {
        self.terminar_baixa(id, "cancelada");
    }

    /// O WebView caiu, e as baixas dele foram junto.
    pub(super) fn perder_baixas(&self, donas: &[u32]) {
        let perdidas: Vec<u32> = ANDANDO.with_borrow(|b| {
            b.iter()
                .filter(|(_, b)| donas.contains(&b.dona))
                .map(|(id, _)| *id)
                .collect()
        });
        for id in perdidas {
            self.terminar_baixa(id, "falhou");
        }
    }

    /// Uma janela que só existiu para baixar fecha, e a baixa passa para a aba que a abriu.
    fn fechar_janela_de_baixa(&self, aba: u32, id: u32) {
        let Some(abridora) = self.abridora_viva(aba) else {
            return;
        };
        ANDANDO.with_borrow_mut(|b| {
            if let Some(baixa) = b.get_mut(&id) {
                baixa.aba = abridora;
            }
        });
        if super::ATIVA.get() == aba {
            self.ativar(abridora);
        }
        self.fechar(&[aba]);
    }

    /// Onde está o arquivo pronto, para abrir depois.
    pub(super) fn lugar_da_baixa(&self, id: u32) -> Resultado<PathBuf> {
        ANONIMAS
            .with_borrow(|a| a.get(&id).cloned())
            .or_else(|| ler_lugares(&self.lista_de_lugares()).remove(&id))
            .ok_or(Erro::NaoEncontrado)
    }

    /// O histórico guarda só o número da baixa. O caminho não passa pela interface.
    fn guardar_lugar(&self, id: u32, caminho: &Path) {
        let lista = self.lista_de_lugares();
        let mut lugares = ler_lugares(&lista);
        lugares.insert(id, caminho.to_owned());
        while lugares.len() > GUARDADAS {
            lugares.pop_first();
        }
        // Primeiro ao lado: se o computador desligar no meio, a lista velha continua inteira.
        let nova = lista.with_extension("novo");
        if let Ok(texto) = serde_json::to_vec(&lugares)
            && fs::write(&nova, texto).is_ok()
        {
            let _ = fs::rename(nova, lista);
        }
    }

    fn lista_de_lugares(&self) -> PathBuf {
        self.casa.dados.with_file_name("baixas.json")
    }
}

fn ler_lugares(lista: &Path) -> BTreeMap<u32, PathBuf> {
    fs::read(lista)
        .ok()
        .and_then(|texto| serde_json::from_slice(&texto).ok())
        .unwrap_or_default()
}

fn nome_de(caminho: &Path) -> String {
    caminho
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}
