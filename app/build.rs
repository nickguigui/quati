/// Os mesmos do `generate_handler!` em `src/lib.rs` e do `capabilities/interface.json`.
const COMANDOS: &[&str] = &[
    "config_ler",
    "config_mudar",
    "funcoes_listar",
    "funcao_ligar",
    "pacote_aplicar",
    "funcoes_padrao",
    "destino",
    "favoritos_listar",
    "favorito_criar",
    "favorito_mudar",
    "favorito_remover",
    "historico_registrar",
    "historico_listar",
    "historico_remover",
    "historico_limpar",
    "baixas_registrar",
    "baixas_listar",
    "baixa_esquecer",
    "abas_guardar",
    "abas_ler",
    "html_escolher",
    "html_pendente",
    "recentes_listar",
    "recente_abrir",
    "recente_remover",
    "som_escolher",
    "som_ler",
    "sons_listar",
    "som_remover",
    "avisos_ler",
];

fn main() {
    // Declarar os comandos liga a lista de permissões também para os do app.
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMANDOS)),
    )
    .expect("falha ao preparar o app");
}
