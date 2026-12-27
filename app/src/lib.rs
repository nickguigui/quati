//! Navegador Qoto.

mod comandos;
mod erro;
mod estado;
#[cfg(test)]
mod testes;

use estado::{Estado, Vaga};
use tauri::{AppHandle, Builder, Runtime};
use tauri_plugin_paginas::Guarda;

/// Tudo do app, menos abrir a janela. Os testes montam o mesmo app sem tela.
fn montar<R: Runtime>(construtor: Builder<R>) -> Builder<R> {
    construtor
        .plugin(tauri_plugin_paginas::init(|_| None))
        .invoke_handler(tauri::generate_handler![
            comandos::config_ler,
            comandos::config_mudar,
            comandos::funcoes_listar,
            comandos::funcao_ligar,
            comandos::pacote_aplicar,
            comandos::funcoes_padrao,
            comandos::destino,
            comandos::favoritos_listar,
            comandos::favorito_criar,
            comandos::favorito_mudar,
            comandos::favorito_remover,
            comandos::historico_registrar,
            comandos::historico_listar,
            comandos::historico_remover,
            comandos::historico_limpar,
            comandos::baixas_registrar,
            comandos::baixas_listar,
            comandos::baixa_esquecer,
            comandos::abas_guardar,
            comandos::abas_ler,
            comandos::html_escolher,
            comandos::html_pendente,
            comandos::recentes_listar,
            comandos::recente_abrir,
            comandos::recente_remover,
            comandos::som_escolher,
            comandos::som_ler,
            comandos::sons_listar,
            comandos::som_remover,
            comandos::avisos_ler,
        ])
        // Vazio até o primeiro uso: a janela já pode chamar comandos antes do `setup` terminar.
        .manage(Vaga::default())
        .manage(Guarda::<R>(ligada))
}

/// Na dúvida, não: sem banco, uma função opcional conta como desligada.
fn ligada<R: Runtime>(app: &AppHandle<R>, funcao: &str) -> bool {
    Estado::de(app).is_ok_and(|e| e.com_funcao(funcao, |_| Ok(())).is_ok())
}

/// Abriram o Qoto de novo. Quem aparece é este, com o arquivo que o outro recebeu.
#[cfg(windows)]
fn segundo<R: Runtime>(app: &AppHandle<R>, argumentos: Vec<String>, pasta: String) {
    use tauri::Manager;
    if let Some(paginas) = app.try_state::<tauri_plugin_paginas::Paginas<R>>() {
        paginas.receber_de_outro(argumentos, pasta);
    }
    if let Some(janela) = app.get_webview_window("main") {
        let _ = janela.unminimize();
        let _ = janela.set_focus();
    }
}

/// O Windows deixa em Downloads o pedaço do que estava baixando quando o app fechou.
#[cfg(windows)]
fn apagar_sobras<R: Runtime>(app: AppHandle<R>) {
    use tauri::{Manager, async_runtime::spawn_blocking};
    spawn_blocking(move || {
        let Ok(estado) = Estado::de(&app) else { return };
        if let Ok(interrompidas) = estado.com_banco(|b| Ok(b.baixas_interrompidas())) {
            app.state::<tauri_plugin_paginas::Paginas<R>>()
                .apagar_sobras(&interrompidas);
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn executar() {
    let construtor = Builder::default();
    // Vem antes de tudo: um segundo Qoto termina aqui, sem mexer nos dados do primeiro.
    #[cfg(windows)]
    let construtor = construtor
        .plugin(tauri_plugin_single_instance::init(segundo))
        .setup(|app| {
            apagar_sobras(app.handle().clone());
            Ok(())
        });
    montar(construtor)
        .run(tauri::generate_context!())
        .expect("falha ao abrir o app");
}
