const COMANDOS: &[&str] = &[
    "ouvir",
    "abrir",
    "trocar",
    "fechar",
    "navegar",
    "voltar",
    "recarregar",
    "layout",
    "areas",
    "margens",
    "informacoes",
    "memoria",
    "quadros_iniciar",
    "quadros_parar",
    "limpar_dados",
    "sair",
    "menu_abrir",
    "menu_fechar",
    "avaliar",
    "tocar",
    "girar",
    "derrubar",
    "registrar",
];

fn main() {
    tauri_plugin::Builder::new(COMANDOS)
        .android_path("android")
        .build();
}
