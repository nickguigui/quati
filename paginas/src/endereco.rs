use crate::{Erro, Resultado};
use url::Url;

/// Endereços internos do app. Um site nunca pode ser aberto neles.
const RESERVADOS: &[&str] = &[
    "tauri.localhost",
    "ipc.localhost",
    "asset.localhost",
    "plugin.localhost",
];

/// Aceita só http e https, e nunca um endereço interno do Tauri.
pub fn conferir(texto: &str) -> Resultado<Url> {
    let url = Url::parse(texto.trim()).map_err(|_| Erro::EnderecoRecusado)?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err(Erro::EnderecoRecusado);
    }
    // O ponto final é válido em DNS e apontaria para o mesmo lugar.
    let maquina = url
        .host_str()
        .ok_or(Erro::EnderecoRecusado)?
        .trim_end_matches('.')
        .to_ascii_lowercase();
    if RESERVADOS.contains(&maquina.as_str()) {
        return Err(Erro::EnderecoRecusado);
    }
    Ok(url)
}

/// Endereços em que a janela da interface pode estar.
pub fn da_interface(url: &Url) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" => url.host_str() == Some("tauri.localhost") && url.port().is_none(),
        "about" => url.as_str() == "about:blank",
        _ => false,
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn interface_nao_abre_sites() {
        let u = |t| Url::parse(t).unwrap();
        assert!(da_interface(&u("tauri://localhost/index.html")));
        assert!(da_interface(&u("http://tauri.localhost/")));
        for ruim in [
            "https://duckduckgo.com/",
            "http://tauri.localhost.exemplo.com/",
            "http://tauri.localhost:8080/",
            "tauri://outro/",
            "file:///x",
            "data:text/html,oi",
        ] {
            assert!(!da_interface(&u(ruim)), "{ruim}");
        }
    }

    #[test]
    fn aceita_sites() {
        for bom in [
            "https://duckduckgo.com",
            " http://exemplo.com.br/caminho?q=1 ",
            "http://192.168.0.1:8080/",
            "https://prova.quati.invalid/contador.html",
        ] {
            assert!(conferir(bom).is_ok(), "{bom}");
        }
    }

    #[test]
    fn recusa_esquemas_perigosos() {
        for ruim in [
            "",
            "duckduckgo.com",
            "javascript:alert(1)",
            "file:///data/data/app/x",
            "content://app/x",
            "data:text/html,oi",
            "tauri://localhost",
            "ipc://localhost/canario",
            "chrome://crash",
            "intent://x#Intent;end",
        ] {
            assert!(conferir(ruim).is_err(), "{ruim}");
        }
    }

    #[test]
    fn recusa_enderecos_internos() {
        for ruim in [
            "http://tauri.localhost/",
            "https://TAURI.localhost/index.html",
            "http://ipc.localhost/canario",
            "http://ipc.localhost./canario",
            "http://usuario:senha@tauri.localhost/",
        ] {
            assert!(conferir(ruim).is_err(), "{ruim}");
        }
    }
}
