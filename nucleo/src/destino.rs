//! O que fazer com o texto da barra: abrir como endereço ou pesquisar.
//!
//! Aqui só se escolhe. Quem dá a última palavra sobre abrir é o `paginas/src/endereco.rs`.

use crate::{Erro, Resultado, config::Busca, texto};
use serde::Serialize;
use std::net::{Ipv4Addr, Ipv6Addr};
use url::Url;

/// Endereço maior que isto não abre nem entra no banco.
pub const MAX_URL: usize = 8192;
const MAX_PESQUISA: usize = 1000;

/// Lista oficial da IANA (data.iana.org/TLD). É ela que separa "asp.net" de "node.js".
const TERMINACOES: &str = include_str!("tlds.txt");
/// Terminações de rede de casa ou de teste, onde quase nunca há certificado.
const PRIVADAS: &[&str] = &["local", "lan", "internal", "home", "test", "localhost"];

/// Esquemas sem `//` que seriam lidos como endereço. Outros, como "filme:titanic", são texto.
const PERIGOSOS: &[&str] = &[
    "javascript",
    "vbscript",
    "data",
    "blob",
    "about",
    "view-source",
    "file",
    "filesystem",
    "content",
    "intent",
    "tauri",
    "ipc",
    "asset",
    "chrome",
    "mailto",
    "tel",
    "sms",
];

/// Os mesmos do `paginas/src/endereco.rs`: por eles o Tauri fala com a interface.
const INTERNOS: &[&str] = &[
    "tauri.localhost",
    "ipc.localhost",
    "asset.localhost",
    "plugin.localhost",
];
/// Onde ficam as páginas HTML da pessoa. Só reabrem por `recente_abrir`.
const LOCAL: &str = "local.quati.invalid";

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "tipo", content = "url", rename_all = "lowercase")]
pub enum Destino {
    Abrir(String),
    Pesquisar(String),
}

pub fn escolher(texto: &str, busca: Busca) -> Resultado<Destino> {
    let texto = texto.trim();
    let url = match esquema(texto) {
        Esquema::Web => Url::parse(texto).ok(),
        Esquema::Outro => return Err(Erro::EnderecoRecusado),
        Esquema::Nenhum => sem_esquema(texto),
    };
    match url {
        Some(url) => conferir(&url).map(|()| Destino::Abrir(url.into())),
        None => pesquisar(texto, busca),
    }
}

/// Endereço que pode ser guardado e reaberto depois: site da internet, nunca interno nem local.
/// Usuário e senha escritos no endereço ficam de fora.
pub fn guardavel(texto: &str) -> Resultado<String> {
    let mut url = Url::parse(texto.trim()).map_err(|_| Erro::EnderecoRecusado)?;
    conferir(&url)?;
    let sem_senha = url.set_username("").and_then(|()| url.set_password(None));
    sem_senha.map_err(|()| Erro::EnderecoRecusado)?;
    Ok(url.into())
}

fn conferir(url: &Url) -> Resultado<()> {
    let maquina = url
        .host_str()
        .ok_or(Erro::EnderecoRecusado)?
        .trim_end_matches('.');
    let local = maquina
        .strip_suffix(LOCAL)
        .is_some_and(|antes| antes.is_empty() || antes.ends_with('.'));
    let recusado = !matches!(url.scheme(), "http" | "https")
        || local
        || INTERNOS.contains(&maquina)
        || url.as_str().len() > MAX_URL;
    if recusado {
        return Err(Erro::EnderecoRecusado);
    }
    Ok(())
}

fn pesquisar(texto: &str, busca: Busca) -> Resultado<Destino> {
    let texto = texto::limpar(texto, MAX_PESQUISA);
    if texto.is_empty() {
        return Err(Erro::EnderecoRecusado);
    }
    let base = match busca {
        Busca::DuckDuckGo => "https://duckduckgo.com/",
        Busca::Google => "https://www.google.com/search",
    };
    let url =
        Url::parse_with_params(base, [("q", texto)]).map_err(|e| Erro::Interno(e.to_string()))?;
    Ok(Destino::Pesquisar(url.into()))
}

enum Esquema {
    Web,
    Outro,
    Nenhum,
}

fn esquema(texto: &str) -> Esquema {
    let Some((antes, depois)) = texto.split_once(':') else {
        return Esquema::Nenhum;
    };
    let antes = antes.to_ascii_lowercase();
    let formato = antes.starts_with(|c: char| c.is_ascii_lowercase())
        && antes
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"+-.".contains(&b));
    if !formato {
        return Esquema::Nenhum;
    }
    if matches!(antes.as_str(), "http" | "https") && depois.starts_with('/') {
        return Esquema::Web;
    }
    // "data: 25 de dezembro" é uma pesquisa em português; "data:text/html,oi" não.
    let colado = depois.starts_with(|c: char| !c.is_whitespace());
    let perigoso =
        PERIGOSOS.contains(&antes.as_str()) && colado && (antes != "data" || depois.contains(','));
    if depois.starts_with("//") || perigoso {
        return Esquema::Outro;
    }
    Esquema::Nenhum
}

/// "exemplo.com/x", "localhost:3000" ou "192.168.0.1:8080". `None` quando é texto comum,
/// e e-mail também é.
fn sem_esquema(texto: &str) -> Option<Url> {
    if texto.contains(char::is_whitespace) {
        return None;
    }
    let fim = texto.find(['/', '?', '#']).unwrap_or(texto.len());
    let (maquina, porta) = separar_porta(&texto[..fim])?;
    if maquina.contains('@') {
        return None;
    }
    if porta.is_some_and(|p| p.parse::<u16>().is_err()) {
        return None;
    }
    // Certificado é raro em IP e em rede de casa. Domínio da internet vai sempre por https.
    let esquema = if numero_de_rede(maquina) || maquina.eq_ignore_ascii_case("localhost") {
        "http"
    } else {
        let url = Url::parse(&format!("https://{maquina}/")).ok()?;
        match terminacao(url.host_str()?)? {
            Terminacao::Privada => "http",
            Terminacao::Internet => "https",
        }
    };
    Url::parse(&format!("{esquema}://{texto}")).ok()
}

fn separar_porta(autoridade: &str) -> Option<(&str, Option<&str>)> {
    // IPv6 tem dois-pontos dentro dos colchetes.
    let corte = autoridade.rfind(']').map_or(0, |i| i + 1);
    let (maquina, porta) = match autoridade[corte..].split_once(':') {
        Some((resto, porta)) => (&autoridade[..corte + resto.len()], Some(porta)),
        None => (autoridade, None),
    };
    (!maquina.is_empty()).then_some((maquina, porta))
}

/// IP escrito por inteiro. O `url` aceitaria "3.14" como 3.0.0.14.
fn numero_de_rede(maquina: &str) -> bool {
    let v6 = maquina
        .strip_prefix('[')
        .and_then(|m| m.strip_suffix(']'))
        .is_some_and(|m| m.parse::<Ipv6Addr>().is_ok());
    v6 || maquina.parse::<Ipv4Addr>().is_ok()
}

enum Terminacao {
    Internet,
    Privada,
}

/// Recebe o domínio já convertido para letras simples (`xn--`), então vale para acentos.
fn terminacao(maquina: &str) -> Option<Terminacao> {
    let (antes, ultima) = maquina.trim_end_matches('.').rsplit_once('.')?;
    let nome = |p: &str| !p.is_empty() && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    if !antes.split('.').all(nome) {
        return None;
    }
    if PRIVADAS.contains(&ultima) {
        return Some(Terminacao::Privada);
    }
    TERMINACOES
        .lines()
        .any(|t| t.eq_ignore_ascii_case(ultima))
        .then_some(Terminacao::Internet)
}

#[cfg(test)]
mod testes {
    use super::*;

    fn abre(texto: &str) -> String {
        match escolher(texto, Busca::DuckDuckGo) {
            Ok(Destino::Abrir(url)) => url,
            outro => panic!("{texto}: {outro:?}"),
        }
    }

    #[test]
    fn endereco_abre() {
        for (texto, url) in [
            ("exemplo.com", "https://exemplo.com/"),
            (" Exemplo.COM.br/a?b=1#c ", "https://exemplo.com.br/a?b=1#c"),
            ("exemplo.com:8443/x", "https://exemplo.com:8443/x"),
            ("exemplo.com?q=1", "https://exemplo.com/?q=1"),
            ("http://exemplo.com", "http://exemplo.com/"),
            (
                "HTTPS://exemplo.com/com espaço",
                "https://exemplo.com/com%20espa%C3%A7o",
            ),
            ("http://roteador/", "http://roteador/"),
            ("localhost", "http://localhost/"),
            ("localhost:3000", "http://localhost:3000/"),
            ("LocalHost:3000/x", "http://localhost:3000/x"),
            ("192.168.0.1", "http://192.168.0.1/"),
            ("192.168.0.1:8080/painel", "http://192.168.0.1:8080/painel"),
            ("[::1]:3000", "http://[::1]:3000/"),
            ("casa.local:8123", "http://casa.local:8123/"),
            ("ação.com.br", "https://xn--ao-siap.com.br/"),
            ("пример.рф", "https://xn--e1afmkfd.xn--p1ai/"),
            (
                "https://prova.quati.invalid/a.html",
                "https://prova.quati.invalid/a.html",
            ),
        ] {
            assert_eq!(abre(texto), url, "{texto}");
        }
    }

    #[test]
    fn texto_pesquisa() {
        for texto in [
            "gatos",
            "node.js",
            "receita de bolo",
            "exemplo.com é seguro",
            "fim. começo",
            "fim.começo",
            "3.14",
            "25.12.2026",
            "1.2.3",
            "999.1.1.1",
            "joao@gmail.com",
            "filme:titanic",
            "site:github.com",
            "data: 25 de dezembro",
            "javascript: o que é",
            "data:25/12/2026",
            "km/h",
            "localhost:abc",
            "exemplo.com:99999",
            "http://",
            "c++.com",
            "a..com",
            ".com",
            "?",
            "[x]",
            "java\nscript:alert(1)",
        ] {
            let d = escolher(texto, Busca::DuckDuckGo);
            assert!(matches!(d, Ok(Destino::Pesquisar(_))), "{texto}: {d:?}");
        }
    }

    #[test]
    fn pesquisa_vai_codificada_no_buscador_escolhido() {
        let texto = "pão & queijo #1";
        assert_eq!(
            escolher(texto, Busca::DuckDuckGo).unwrap(),
            Destino::Pesquisar("https://duckduckgo.com/?q=p%C3%A3o+%26+queijo+%231".into())
        );
        assert_eq!(
            escolher(texto, Busca::Google).unwrap(),
            Destino::Pesquisar("https://www.google.com/search?q=p%C3%A3o+%26+queijo+%231".into())
        );
    }

    #[test]
    fn perigoso_e_interno_nunca_abrem() {
        for texto in [
            "",
            "   ",
            "javascript:alert(1)",
            "JaVaScRiPt:alert( 1 )",
            "file:///C:/Meus Documentos/x.html",
            "data:text/html,<script>1</script>",
            "content://app/x",
            "intent://x#Intent;end",
            "intent:#Intent;end",
            "tauri://localhost",
            "whatsapp://send",
            "about:blank",
            "http://tauri.localhost/",
            "tauri.localhost",
            "ipc.localhost:80/x",
            "http://%74auri.localhost/",
            "https://ＴＡＵＲＩ.localhost./",
            "https://a:b@ipc.localhost/",
            "https://0123456789abcdef0123456789abcdef.local.quati.invalid/index.html",
            "https://local.quati.invalid/",
        ] {
            let d = escolher(texto, Busca::Google);
            assert!(matches!(d, Err(Erro::EnderecoRecusado)), "{texto}: {d:?}");
        }
    }

    #[test]
    fn o_que_abre_e_sempre_http_e_nunca_interno() {
        // Junta pedaços que costumam enganar leitores de endereço.
        let pedacos = [
            "javascript:",
            "http:",
            "https://",
            "//",
            "/",
            "\\",
            "@",
            ":",
            " ",
            "\t",
            "\0",
            ".",
            "tauri",
            "localhost",
            "ipc",
            "com",
            "%74",
            "#",
            "?",
            "[::1]",
            "data:",
            ",",
            "80",
        ];
        for a in pedacos {
            for b in pedacos {
                for c in pedacos {
                    for d in pedacos {
                        let texto = format!("{a}{b}{c}{d}");
                        if let Ok(Destino::Abrir(url)) = escolher(&texto, Busca::Google) {
                            let url = Url::parse(&url).unwrap();
                            assert!(matches!(url.scheme(), "http" | "https"), "{texto:?}");
                            assert!(conferir(&url).is_ok(), "{texto:?}");
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn guarda_so_site_da_internet() {
        assert_eq!(
            guardavel("https://exemplo.com").unwrap(),
            "https://exemplo.com/"
        );
        assert_eq!(
            guardavel("https://ana:segredo@exemplo.com/x").unwrap(),
            "https://exemplo.com/x"
        );
        for ruim in [
            "exemplo.com",
            "blob:https://exemplo.com/1",
            "https://abc.local.quati.invalid/",
            "http://tauri.localhost/",
        ] {
            assert!(guardavel(ruim).is_err(), "{ruim}");
        }
        assert!(guardavel(&format!("https://exemplo.com/{}", "a".repeat(MAX_URL))).is_err());
    }
}
