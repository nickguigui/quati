//! Navegador Quati.

use tauri::{Builder, Runtime};

/// Tudo do app, menos abrir a janela. Os testes montam o mesmo app sem tela.
fn montar<R: Runtime>(construtor: Builder<R>) -> Builder<R> {
    construtor.plugin(tauri_plugin_paginas::init(|_| None))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn executar() {
    montar(Builder::default())
        .run(tauri::generate_context!())
        .expect("falha ao abrir o app");
}

#[cfg(test)]
mod testes {
    #[test]
    fn app_abre_com_a_configuracao_real() {
        let contexto = tauri::generate_context!();
        assert_eq!(contexto.config().plugins.0["paginas"]["exigirProcessoSeparado"], true);
        super::montar(tauri::test::mock_builder()).build(contexto).expect("o app não abriu");
    }
}
