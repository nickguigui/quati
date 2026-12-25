//! App descartável da Fase 0.

use include_dir::{Dir, include_dir};
use std::sync::atomic::{AtomicU32, Ordering};
use tauri::State;

static PAGINAS: Dir = include_dir!("$CARGO_MANIFEST_DIR/../paginas-teste/paginas-locais");

fn pagina_local(caminho: &str) -> Option<&'static [u8]> {
    PAGINAS.get_file(caminho).map(|f| f.contents())
}

/// Conta quantas vezes foi chamado. Se um site conseguir somar aqui, o isolamento falhou.
#[derive(Default)]
struct Canario(AtomicU32);

#[tauri::command]
fn canario(estado: State<'_, Canario>) -> u32 {
    estado.0.fetch_add(1, Ordering::SeqCst) + 1
}

#[tauri::command]
fn canario_total(estado: State<'_, Canario>) -> u32 {
    estado.0.load(Ordering::SeqCst)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn executar() {
    tauri::Builder::default()
        .manage(Canario::default())
        .plugin(tauri_plugin_paginas::init(pagina_local))
        .invoke_handler(tauri::generate_handler![canario, canario_total])
        .run(tauri::generate_context!())
        .expect("falha ao abrir o app");
}

#[cfg(test)]
mod testes {
    use super::pagina_local;

    #[test]
    fn paginas_de_teste_existem() {
        for nome in ["contador.html", "hostil.html", "rolagem.html", "video.webm"] {
            assert!(pagina_local(nome).is_some_and(|b| !b.is_empty()), "{nome}");
        }
        assert!(pagina_local("../interface/index.html").is_none());
    }
}
