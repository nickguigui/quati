//! WebViews de sites, separados da interface e sem ponte com o app.
//!
//! A interface fala com este plugin pelos comandos do Tauri. Os sites abrem em
//! WebViews que o Tauri não conhece: Kotlin no Android, WebView2 no Windows.

mod arquivo;
mod comandos;
mod endereco;
mod erro;

// Só contas com texto e caminho, do Windows: assim os testes delas rodam no Linux.
#[cfg(any(windows, test))]
#[cfg_attr(not(windows), allow(dead_code))]
#[path = "windows/regras.rs"]
mod regras;
#[cfg(any(windows, test))]
#[cfg_attr(not(windows), allow(dead_code))]
#[path = "windows/sobras.rs"]
mod sobras;

#[cfg(target_os = "android")]
#[path = "android.rs"]
mod sistema;
#[cfg(windows)]
#[path = "windows/mod.rs"]
mod sistema;
#[cfg(not(any(target_os = "android", windows)))]
#[path = "outros.rs"]
mod sistema;

pub use arquivo::Arquivo;
pub use comandos::conferir_escutas;
pub use erro::{Erro, Resultado};
pub use sistema::Paginas;

use tauri::{
    AppHandle, Manager, Runtime,
    plugin::{Builder, TauriPlugin},
};

/// Devolve o conteúdo de uma página que vem dentro do app. No Android, elas ficam nos
/// arquivos do APK e esta função não é usada.
pub type Locais = fn(&str) -> Option<&'static [u8]>;

/// O app responde se uma função opcional está ligada. Precisa entrar com `manage` antes da
/// janela abrir. Sem ela, tudo vale: é o caso do app de prova.
pub struct Guarda<R: Runtime>(pub fn(&AppHandle<R>, &str) -> bool);

/// A configuração (`plugins.paginas`) é lida pela parte de cada sistema. O tipo `Value`
/// aceita o app que não configura nada.
pub fn init<R: Runtime>(locais: Locais) -> TauriPlugin<R, serde_json::Value> {
    Builder::<R, serde_json::Value>::new("paginas")
        // A interface nunca sai dos endereços do app. Um site só abre pelo comando `abrir`.
        .on_navigation(|_, url| endereco::da_interface(url))
        .invoke_handler(tauri::generate_handler![
            comandos::ouvir,
            comandos::abrir,
            comandos::trocar,
            comandos::fechar,
            comandos::navegar,
            comandos::voltar,
            comandos::recarregar,
            comandos::layout,
            comandos::areas,
            comandos::margens,
            comandos::informacoes,
            comandos::memoria,
            comandos::quadros_iniciar,
            comandos::quadros_parar,
            comandos::limpar_dados,
            comandos::sair,
            comandos::menu_abrir,
            comandos::menu_fechar,
            comandos::avancar,
            comandos::parar,
            comandos::suspender,
            comandos::foto,
            comandos::responder,
            comandos::baixa_cancelar,
            comandos::baixa_abrir,
            comandos::motor_atualizar,
            comandos::barra_do_sistema,
            comandos::esconder_miniatura,
            comandos::tema,
            #[cfg(feature = "prova")]
            comandos::avaliar,
            #[cfg(feature = "prova")]
            comandos::tocar,
            #[cfg(feature = "prova")]
            comandos::girar,
            #[cfg(feature = "prova")]
            comandos::derrubar,
            #[cfg(feature = "prova")]
            comandos::registrar,
        ])
        .setup(move |app, api| {
            app.manage(Paginas::novo(app, api, locais)?);
            Ok(())
        })
        .build()
}
