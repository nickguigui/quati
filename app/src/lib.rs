//! Navegador Quati.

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn executar() {
    montar(Builder::default())
        .run(tauri::generate_context!())
        .expect("falha ao abrir o app");
}
