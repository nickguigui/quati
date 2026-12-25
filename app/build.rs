fn main() {
    // Declarar os comandos liga a lista de permissões também para os do app.
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[])),
    )
    .expect("falha ao preparar o app");
}
