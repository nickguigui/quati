//! Navegador Quati.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn executar() {
    tauri::Builder::default()
        .plugin(tauri_plugin_paginas::init(|_| None))
        .run(tauri::generate_context!())
        .expect("falha ao abrir o app");
}
