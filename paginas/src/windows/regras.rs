//! O que é só conta com texto e caminho. Fica separado para os testes rodarem fora do Windows.

use crate::endereco;
use serde_json::Value;
use std::{
    fmt::Write,
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};
use tauri::Url;

// ------------------------------------------------------------------ nomes de arquivo

/// Em bytes. O caminho inteiro precisa caber nos 260 que muito programa do Windows ainda aceita.
const MAXIMO_NOME: usize = 150;

/// O nome vem do site. Daqui sai um nome simples: nunca é caminho nem aparelho do Windows, e não tem
/// letra invisível, que serviria para esconder a extensão verdadeira.
pub fn nome_limpo(bruto: &str) -> String {
    let fim = bruto
        .trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default();
    let visivel: String = fim
        .chars()
        .filter(|c| !invisivel(*c) && !r#"<>:"|?*"#.contains(*c))
        .collect();
    let junto = visivel.split_whitespace().collect::<Vec<_>>().join(" ");
    let nome = match junto.trim_matches([' ', '.']) {
        "" => "arquivo",
        nome => nome,
    };
    let nome = match extensao(nome) {
        Some(fim) => {
            let base = &nome[..nome.len() - fim.len() - 1];
            format!("{}.{fim}", encurtar(base, MAXIMO_NOME - fim.len() - 1))
        }
        None => encurtar(nome, MAXIMO_NOME).to_owned(),
    };
    if reservado(&nome) {
        format!("_{nome}")
    } else {
        nome
    }
}

/// Controles e marcas que não aparecem, como a que inverte a ordem das letras: `fatura\u{202e}fdp.exe`
/// seria mostrado como `faturaexe.pdf`. Espaço e quebra de linha viram espaço depois.
fn invisivel(c: char) -> bool {
    (c.is_control() && !c.is_whitespace())
        || matches!(c,
            '\u{ad}' | '\u{600}'..='\u{605}' | '\u{61c}' | '\u{6dd}' | '\u{70f}' | '\u{180e}'
            | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{206f}'
            | '\u{feff}' | '\u{fff9}'..='\u{fffb}' | '\u{e0000}'..='\u{e007f}')
}

/// Nomes que o Windows entende como aparelho, com qualquer extensão e em qualquer pasta.
fn reservado(nome: &str) -> bool {
    let base = nome.split('.').next().unwrap_or_default().trim_end();
    let base = base.to_uppercase();
    if matches!(
        base.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$" | "CLOCK$"
    ) {
        return true;
    }
    let porta = base.strip_prefix("COM").or(base.strip_prefix("LPT"));
    porta.is_some_and(|n| {
        let mut letras = n.chars();
        matches!(letras.next(), Some('0'..='9' | '¹' | '²' | '³')) && letras.next().is_none()
    })
}

pub fn extensao(nome: &str) -> Option<&str> {
    let (base, fim) = nome.rsplit_once('.')?;
    let vale = (1..=10).contains(&fim.len()) && fim.bytes().all(|b| b.is_ascii_alphanumeric());
    (vale && !base.is_empty()).then_some(fim)
}

/// Nunca corta no meio de uma letra.
fn encurtar(texto: &str, maximo: usize) -> &str {
    let mut fim = maximo.min(texto.len());
    while !texto.is_char_boundary(fim) {
        fim -= 1;
    }
    texto[..fim].trim_end_matches([' ', '.'])
}

/// `foto.png`, depois `foto (1).png`... `None` se até o milésimo já existe.
pub fn nome_livre(nome: &str, existe: impl Fn(&str) -> bool) -> Option<String> {
    let (base, fim) = match extensao(nome) {
        Some(fim) => (&nome[..nome.len() - fim.len() - 1], format!(".{fim}")),
        None => (nome, String::new()),
    };
    std::iter::once(nome.to_owned())
        .chain((1..1000).map(|n| format!("{base} ({n}){fim}")))
        .find(|n| !existe(n))
}

/// Se o arquivo pode abrir direto no programa dele. É uma lista do que se sabe que só mostra algo:
/// uma lista do que é perigoso sempre esquece algum. O resto (.exe, .js, .lnk...) aparece na pasta.
pub fn abre_direto(nome: &str) -> bool {
    const SEGUROS: &[&str] = &[
        "pdf", "txt", "csv", "md", "log", "json", "xml", "html", "htm", "svg", "epub", "rtf",
        "docx", "xlsx", "pptx", "odt", "ods", "odp", "png", "jpg", "jpeg", "gif", "webp", "bmp",
        "avif", "heic", "tif", "tiff", "mp3", "ogg", "oga", "opus", "wav", "m4a", "aac", "flac",
        "mp4", "m4v", "webm", "ogv", "mkv", "mov", "avi", "zip", "7z", "rar", "tar", "gz",
    ];
    extensao(nome).is_some_and(|fim| SEGUROS.contains(&fim.to_ascii_lowercase().as_str()))
}

/// O que o seletor e o "Abrir com" aceitam.
pub fn e_html_ou_zip(nome: &str) -> bool {
    extensao(nome).is_some_and(|fim| {
        ["html", "htm", "zip"]
            .iter()
            .any(|aceito| fim.eq_ignore_ascii_case(aceito))
    })
}

/// O arquivo do "Abrir com", na linha de comando de um Qoto: deste ou de um segundo. O caminho pode
/// ser relativo a `pasta`, que é de onde aquele Qoto foi aberto.
pub fn arquivo_pedido<A: Into<PathBuf>>(
    argumentos: impl IntoIterator<Item = A>,
    pasta: &Path,
) -> Option<PathBuf> {
    // O primeiro é o próprio programa.
    argumentos
        .into_iter()
        .skip(1)
        .map(|a| pasta.join(a.into()))
        .find(|c| {
            let nome = c.file_name().unwrap_or_default().to_string_lossy();
            e_html_ou_zip(&nome) && c.is_file()
        })
}

// ----------------------------------------------------------------------- endereços

/// `https://site.com:8080`. Vazio se o endereço não é da web.
pub fn origem(endereco: &str) -> String {
    Url::parse(endereco)
        .map(|url| url.origin())
        .ok()
        .filter(|origem| origem.is_tuple())
        .map(|origem| origem.ascii_serialization())
        .filter(|texto| texto.starts_with("http://") || texto.starts_with("https://"))
        .unwrap_or_default()
}

/// Para onde vai um endereço que a página quer abrir.
#[derive(Debug, PartialEq)]
pub enum Destino {
    Aqui,
    /// Link da internet dentro de um HTML do computador.
    AbaComum,
    OutroPrograma(String),
    Nenhum,
}

/// `maquina` é a do HTML local, se a aba for de um.
pub fn destino(url: &str, maquina: Option<&str>) -> Destino {
    if url == "about:blank" {
        return Destino::Aqui;
    }
    let Ok(lido) = endereco::conferir(url) else {
        return externo(url).map_or(Destino::Nenhum, Destino::OutroPrograma);
    };
    let alvo = lido.host_str().unwrap_or_default();
    let https = lido.scheme() == "https" && lido.port().is_none();
    match maquina {
        Some(maquina) if https && alvo == maquina => Destino::Aqui,
        // Ninguém entra no HTML local de outra aba.
        _ if alvo.trim_end_matches('.').ends_with(FINAL_LOCAL) => Destino::Nenhum,
        Some(_) => Destino::AbaComum,
        None => Destino::Aqui,
    }
}

/// Se um `blob:`, documento que um site monta na memória, é de quem quer abri-lo. No HTML local vale
/// só o do próprio arquivo: um quadro da internet dentro dele não ganha uma aba com a pasta.
pub fn documento_proprio(url: &str, quem: &str, maquina: Option<&str>) -> bool {
    let dono = origem(url);
    url.starts_with("blob:")
        && !dono.is_empty()
        && dono == origem(quem)
        && maquina.is_none_or(|m| dono == format!("https://{m}"))
}

/// O que a navegação já mostrou.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum Conteudo {
    #[default]
    Nada,
    Pagina,
    /// A página de erro do motor.
    Erro,
}

/// O erro que a interface conhece, a partir do `COREWEBVIEW2_WEB_ERROR_STATUS`.
///
/// Uma resposta 404 com texto próprio também chega como falha, mas a página aparece: não é erro.
pub fn defeito(status: i32, conteudo: Conteudo, http: i32) -> Option<&'static str> {
    match (status, conteudo) {
        (1..=5, _) => Some("certificado"),
        (11, _) => Some("sem_internet"),
        (13, _) => Some("nao_encontrado"),
        // Servidor fora do ar, conexão recusada e redirecionamento sem fim: nunca há página.
        (6 | 12 | 15, _) => Some("falhou"),
        (_, Conteudo::Pagina) => None,
        (7, _) => Some("demorou"),
        // Desconhecido, interrompida e cancelada: a pessoa parou, virou download ou era de outro programa.
        (0 | 9, Conteudo::Nada) | (14, _) => None,
        _ if matches!(http, 404 | 410) => Some("nao_encontrado"),
        _ => Some("falhou"),
    }
}

/// Link para outro programa, pronto para entregar ao Windows. `None`: não pode sair do navegador.
pub fn externo(link: &str) -> Option<String> {
    // Do motor, do app, de arquivos do aparelho, e os que já serviram para atacar o Windows por um link.
    const RECUSADOS: &[&str] = &[
        "about",
        "asset",
        "blob",
        "chrome",
        "chrome-error",
        "chrome-extension",
        "content",
        "data",
        "devtools",
        "edge",
        "extension",
        "file",
        "filesystem",
        "hcp",
        "http",
        "https",
        "intent",
        "ipc",
        "its",
        "jar",
        "javascript",
        "ldap",
        "mhtml",
        "microsoft-edge",
        "mk",
        "ms-appinstaller",
        "ms-cxh",
        "ms-cxh-full",
        "ms-help",
        "ms-its",
        "ms-msdt",
        "ms-officecmd",
        "res",
        "search",
        "search-ms",
        "shell",
        "smb",
        "tauri",
        "vbscript",
        "view-source",
        "ws",
        "wss",
    ];
    let link = link.trim();
    let (esquema, resto) = link.split_once(':')?;
    let esquema = esquema.to_ascii_lowercase();
    let formato = esquema.starts_with(|c: char| c.is_ascii_lowercase())
        && esquema
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"+.-".contains(&b));
    if !formato || RECUSADOS.contains(&esquema.as_str()) || link.len() > 2048 {
        return None;
    }
    // Uma aspa ou um espaço dentro do link viraria outro argumento para o programa que o recebe.
    Some(format!(
        "{esquema}:{}",
        codificar(resto, b";/?:@&=+$,!()*-._~#[]%")
    ))
}

fn codificar(texto: &str, passam: &[u8]) -> String {
    let mut saida = String::with_capacity(texto.len());
    for b in texto.bytes() {
        if b.is_ascii_alphanumeric() || passam.contains(&b) {
            saida.push(b as char);
        } else {
            let _ = write!(saida, "%{b:02X}");
        }
    }
    saida
}

fn decodificar(texto: &str) -> Option<String> {
    let bytes = texto.as_bytes();
    let mut saida = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let par = texto.get(i + 1..i + 3)?;
            if !par.bytes().all(|b| b.is_ascii_hexdigit()) {
                return None;
            }
            saida.push(u8::from_str_radix(par, 16).ok()?);
            i += 3;
        } else {
            saida.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(saida).ok()
}

// ---------------------------------------------------------------------- HTML local

/// O final `.invalid` nunca existe na internet, então não esconde um site de verdade.
const FINAL_LOCAL: &str = ".local.qoto.invalid";

pub fn maquina_local(id: &str) -> String {
    format!("{id}{FINAL_LOCAL}")
}

/// `caminho` é relativo e cru, como `meu site/página #1.html`.
pub fn endereco_local(maquina: &str, caminho: &str) -> String {
    let partes: Vec<String> = caminho
        .split('/')
        .filter(|p| !p.is_empty())
        .map(|p| codificar(p, b"-._~"))
        .collect();
    format!("https://{maquina}/{}", partes.join("/"))
}

/// O arquivo que um endereço pede, só se estiver dentro da pasta. `raiz` já é o caminho canônico, e
/// `caminho` vem do endereço, ainda codificado.
///
/// O caminho canônico resolve atalhos, então um que aponte para fora também fica de fora.
pub fn arquivo_local(raiz: &Path, caminho: &str) -> Option<PathBuf> {
    let mut alvo = raiz.to_path_buf();
    for parte in caminho.split('/').filter(|p| !p.is_empty()) {
        let nome = decodificar(parte)?;
        // `:` abre um trecho escondido de outro arquivo, e o Windows ignora ponto e espaço no fim.
        let ruim = nome.is_empty()
            || nome.contains(['/', '\\', ':', '\0'])
            || nome.ends_with(['.', ' '])
            || reservado(&nome);
        if ruim {
            return None;
        }
        alvo.push(nome);
    }
    let mut real = alvo.canonicalize().ok()?;
    if real.is_dir() {
        real = real.join("index.html").canonicalize().ok()?;
    }
    (real.starts_with(raiz) && real.is_file()).then_some(real)
}

/// Sem tipo certo, o motor recusa módulos e estilos. O conjunto de letras é decidido por quem serve.
pub fn tipo(nome: &str) -> &'static str {
    let fim = extensao(nome).unwrap_or_default().to_ascii_lowercase();
    match fim.as_str() {
        "html" | "htm" => "text/html",
        "xhtml" => "application/xhtml+xml",
        "css" => "text/css",
        "js" | "mjs" => "text/javascript",
        "json" | "map" => "application/json",
        "webmanifest" => "application/manifest+json",
        "wasm" => "application/wasm",
        "xml" => "text/xml",
        "txt" | "md" => "text/plain",
        "csv" => "text/csv",
        "vtt" => "text/vtt",
        "pdf" => "application/pdf",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "bmp" => "image/bmp",
        "mp3" => "audio/mpeg",
        "ogg" | "oga" | "opus" => "audio/ogg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        "flac" => "audio/flac",
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "ogv" => "video/ogg",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        _ => "application/octet-stream",
    }
}

/// Quanto vai de cada vez para quem pede "daqui até o fim". O motor pede o resto depois.
const PEDACO: u64 = 4 * 1024 * 1024;

/// O que um cabeçalho `Range` pede. O vídeo depende disto para pular.
#[derive(Debug, PartialEq)]
pub enum Trecho {
    Inteiro,
    /// Primeiro e último byte.
    Parte(u64, u64),
    Impossivel,
}

pub fn trecho(cabecalho: &str, tamanho: u64) -> Trecho {
    // Vários trechos de uma vez são raros, e responder tudo também vale.
    let Some((de, ate)) = cabecalho
        .trim()
        .strip_prefix("bytes=")
        .filter(|pedido| !pedido.contains(','))
        .and_then(|pedido| pedido.split_once('-'))
    else {
        return Trecho::Inteiro;
    };
    let (de, ate) = (de.trim(), ate.trim());
    let (inicio, fim) = match (de.parse::<u64>(), ate.parse::<u64>()) {
        (Ok(inicio), Ok(fim)) if inicio <= fim => (inicio, fim),
        (Ok(inicio), Err(_)) if ate.is_empty() => (inicio, inicio.saturating_add(PEDACO - 1)),
        (Err(_), Ok(ultimos)) if de.is_empty() && ultimos > 0 => {
            (tamanho.saturating_sub(ultimos), u64::MAX)
        }
        _ => return Trecho::Inteiro,
    };
    if inicio < tamanho {
        Trecho::Parte(inicio, fim.min(tamanho - 1))
    } else {
        Trecho::Impossivel
    }
}

/// A resposta passa inteira pela memória. Vídeo grande vem aos pedaços e não chega perto disto.
const MAXIMO_RESPOSTA: u64 = 256 * 1024 * 1024;

pub struct Resposta {
    pub codigo: i32,
    pub cabecalhos: String,
    pub corpo: Vec<u8>,
}

/// Nada fica guardado no motor, e nenhum outro site consegue usar os arquivos.
const CABECALHOS: &str = "Cache-Control: no-store\n\
    X-Content-Type-Options: nosniff\n\
    Cross-Origin-Resource-Policy: same-origin\n\
    Referrer-Policy: same-origin\n\
    Accept-Ranges: bytes";

pub fn vazia(codigo: i32, mais: &str) -> Resposta {
    Resposta {
        codigo,
        cabecalhos: format!("{CABECALHOS}\nContent-Length: 0{mais}"),
        corpo: Vec::new(),
    }
}

pub fn servir(raiz: &Path, url: &str, metodo: &str, faixa: &str) -> Resposta {
    if !matches!(metodo, "GET" | "HEAD") {
        return vazia(405, "\nAllow: GET, HEAD");
    }
    let arquivo = Url::parse(url)
        .ok()
        .and_then(|url| arquivo_local(raiz, url.path()));
    arquivo
        .and_then(|arquivo| ler(&arquivo, metodo == "HEAD", faixa).ok())
        .unwrap_or_else(|| vazia(404, ""))
}

fn ler(caminho: &Path, so_cabecalhos: bool, faixa: &str) -> io::Result<Resposta> {
    let mut arquivo = File::open(caminho)?;
    let total = arquivo.metadata()?.len();
    let (codigo, de, quantos) = match trecho(faixa, total) {
        Trecho::Impossivel => return Ok(vazia(416, &format!("\nContent-Range: bytes */{total}"))),
        Trecho::Parte(de, ate) => (206, de, (ate - de + 1).min(MAXIMO_RESPOSTA)),
        Trecho::Inteiro if total > MAXIMO_RESPOSTA && !so_cabecalhos => return Ok(vazia(413, "")),
        Trecho::Inteiro => (200, 0, total),
    };
    let mut corpo = Vec::new();
    if !so_cabecalhos {
        arquivo.seek(SeekFrom::Start(de))?;
        arquivo.take(quantos).read_to_end(&mut corpo)?;
    }
    let nome = caminho.file_name().unwrap_or_default().to_string_lossy();
    let tipo = tipo(&nome);
    // Quem não diz as letras que usa apareceria com os acentos trocados.
    let letras =
        if codigo == 200 && tipo.starts_with("text/") && std::str::from_utf8(&corpo).is_ok() {
            "; charset=utf-8"
        } else {
            ""
        };
    let tamanho = if so_cabecalhos {
        quantos
    } else {
        corpo.len() as u64
    };
    let mut cabecalhos =
        format!("{CABECALHOS}\nContent-Type: {tipo}{letras}\nContent-Length: {tamanho}");
    if codigo == 206 {
        let ate = (de + tamanho).saturating_sub(1);
        cabecalhos += &format!("\nContent-Range: bytes {de}-{ate}/{total}");
    }
    Ok(Resposta {
        codigo,
        cabecalhos,
        corpo,
    })
}

// --------------------------------------------------------------------------- outros

/// Endereços de antes e de depois do atual, na resposta de `Page.getNavigationHistory`. O mais
/// próximo fica por último nas duas listas.
pub fn enderecos(historico: &Value) -> (Vec<String>, Vec<String>) {
    let atual = historico["currentIndex"].as_u64().unwrap_or(0) as usize;
    let (mut antes, mut adiante) = (Vec::new(), Vec::new());
    for (i, pagina) in historico["entries"]
        .as_array()
        .into_iter()
        .flatten()
        .enumerate()
    {
        let url = pagina["url"].as_str().unwrap_or_default();
        // O começo vazio de todo WebView também está na lista.
        if i == atual || endereco::conferir(url).is_err() {
            continue;
        }
        let lista = if i < atual { &mut antes } else { &mut adiante };
        lista.push(url.to_owned());
    }
    adiante.reverse();
    (antes, adiante)
}

/// O texto vem do site e pode ter megabytes.
pub fn cortar(mut texto: String, maximo: usize) -> String {
    if let Some((fim, _)) = texto.char_indices().nth(maximo) {
        texto.truncate(fim);
    }
    texto
}

/// Impede um site de repetir sem parar algo que incomoda.
///
/// Deixa passar `maximo` vezes. Volta a deixar quando a pessoa clica de novo na página, ou depois de
/// `descanso` sem tentativa: leitor de tela e algumas teclas não contam como clique.
pub struct Freio {
    maximo: u32,
    descanso: Duration,
    usados: u32,
    clique: u32,
    ultima: Option<Instant>,
}

impl Freio {
    pub fn novo(maximo: u32, descanso: Duration) -> Self {
        Self {
            maximo,
            descanso,
            usados: 0,
            clique: 0,
            ultima: None,
        }
    }

    pub fn passa(&mut self, clique: u32, agora: Instant) -> bool {
        let descansou = self
            .ultima
            .is_none_or(|u| agora.duration_since(u) > self.descanso);
        if clique != self.clique || descansou {
            self.usados = 0;
        }
        self.clique = clique;
        self.ultima = Some(agora);
        self.usados = self.usados.saturating_add(1);
        self.usados <= self.maximo
    }
}

/// Se o `WM_PARENTNOTIFY` é de alguém apertando o mouse (esquerdo, direito ou do meio) ou o dedo.
pub fn e_clique(w: usize) -> bool {
    matches!(w & 0xFFFF, 0x0201 | 0x0204 | 0x0207 | 0x0246)
}

/// Quantas vezes uma tecla desceu. Segurar conta uma vez só.
#[derive(Default)]
pub struct Teclado {
    apertada: bool,
    vezes: u32,
}

impl Teclado {
    pub fn ver(&mut self, apertada: bool) -> u32 {
        if apertada && !self.apertada {
            self.vezes = self.vezes.wrapping_add(1);
        }
        self.apertada = apertada;
        self.vezes
    }

    /// Este aperto não conta.
    pub fn esquecer(&mut self, apertada: bool) {
        self.apertada = apertada;
    }
}

/// Uma página que estava escondida e reapareceu.
///
/// A localização que ela pediu escondida, o motor segura e solta na volta. Seria uma pergunta velha,
/// que a pessoa não pediu. Um clique na página encerra a espera: daí em diante, o pedido é novo.
#[derive(Clone, Copy)]
pub struct Volta {
    pub cliques: u32,
    pub quando: Instant,
}

impl Volta {
    pub fn recente(self, cliques: u32, agora: Instant) -> bool {
        cliques == self.cliques && agora.duration_since(self.quando) < Duration::from_secs(3)
    }
}

/// O que `rolagem.js` respondeu. A página é do site: fora das três palavras, nada passa.
pub fn sentido(resposta: &Value) -> Option<&'static str> {
    let dito = resposta["result"]["value"].as_str()?;
    ["baixo", "cima", "topo"].into_iter().find(|s| *s == dito)
}

#[cfg(test)]
mod testes {
    use super::*;
    use serde_json::json;
    use std::fs;

    #[test]
    fn nome_nunca_e_caminho() {
        for (bruto, limpo) in [
            ("foto.png", "foto.png"),
            ("../../Windows/System32/evil.dll", "evil.dll"),
            (r"..\..\Start Menu\Programs\Startup\a.bat", "a.bat"),
            (r"C:\x.txt", "x.txt"),
            ("C:x.txt", "Cx.txt"),
            ("nota.txt:escondido.exe", "nota.txtescondido.exe"),
            ("a.exe. . ", "a.exe"),
            (".htaccess", "htaccess"),
            ("", "arquivo"),
            ("...", "arquivo"),
            ("pasta/", "pasta"),
            ("a\r\n b\tc.txt", "a b c.txt"),
            ("fatura\u{202e}fdp.exe", "faturafdp.exe"),
            ("relatório anual (2).pdf", "relatório anual (2).pdf"),
        ] {
            assert_eq!(nome_limpo(bruto), limpo, "{bruto:?}");
        }
    }

    #[test]
    fn nome_de_aparelho_do_windows_muda() {
        for ruim in [
            "con",
            "NUL.txt",
            "Com1.tar.gz",
            "lpt9",
            "COM¹.txt",
            "aux .txt",
        ] {
            assert!(nome_limpo(ruim).starts_with('_'), "{ruim}");
        }
        for bom in ["contas.txt", "COM10.txt", "nulo", "com.txt"] {
            assert_eq!(nome_limpo(bom), bom);
        }
    }

    #[test]
    fn nome_comprido_guarda_a_extensao() {
        let nome = nome_limpo(&format!("{}.pdf", "ação".repeat(200)));
        assert!(
            nome.len() <= MAXIMO_NOME && nome.ends_with(".pdf"),
            "{nome}"
        );
        assert!(nome_limpo(&"x".repeat(900)).len() <= MAXIMO_NOME);
        // Uma "extensão" comprida não conta, senão o corte daria número negativo.
        assert!(nome_limpo(&format!("a.{}", "b".repeat(900))).len() <= MAXIMO_NOME);
    }

    #[test]
    fn nome_repetido_ganha_numero() {
        let tem = ["a.txt", "a (1).txt", "semfim"];
        let existe = |n: &str| tem.contains(&n);
        assert_eq!(nome_livre("a.txt", existe).unwrap(), "a (2).txt");
        assert_eq!(nome_livre("semfim", existe).unwrap(), "semfim (1)");
        assert_eq!(nome_livre("novo.txt", existe).unwrap(), "novo.txt");
        assert!(nome_livre("a.txt", |_| true).is_none());
    }

    #[test]
    fn perigoso_nunca_abre_direto() {
        for fim in [
            "exe",
            "EXE",
            "msi",
            "msix",
            "appx",
            "bat",
            "cmd",
            "ps1",
            "psm1",
            "js",
            "jse",
            "vbs",
            "vbe",
            "wsf",
            "wsh",
            "scr",
            "com",
            "pif",
            "cpl",
            "lnk",
            "url",
            "hta",
            "reg",
            "jar",
            "chm",
            "inf",
            "msc",
            "iso",
            "img",
            "vhd",
            "vhdx",
            "docm",
            "xlsm",
            "xll",
            "one",
            "settingcontent-ms",
            "library-ms",
            "search-ms",
            "appinstaller",
            "dll",
            "sys",
        ] {
            assert!(!abre_direto(&format!("fatura.pdf.{fim}")), "{fim}");
        }
        for ruim in ["semfim", "", ".pdf", "a.pdf ", "a.pdf."] {
            assert!(!abre_direto(ruim), "{ruim:?}");
        }
        assert!(abre_direto("a.exe.PDF") && abre_direto("foto.jpg"));
    }

    #[test]
    fn so_html_e_zip_entram() {
        for bom in ["a.HTML", "b.htm", "c.zip"] {
            assert!(e_html_ou_zip(bom), "{bom}");
        }
        for ruim in ["a.html.exe", "html", "a.mht", ".zip"] {
            assert!(!e_html_ou_zip(ruim), "{ruim}");
        }
    }

    #[test]
    fn arquivo_pedido_vale_da_pasta_de_quem_pediu() {
        let pasta = pasta_de_teste("pedido");
        let outra = pasta.join("outra pasta");
        fs::create_dir_all(outra.join("pasta.html")).unwrap();
        let pagina = outra.join("página 1.html");
        fs::write(&pagina, "x").unwrap();
        fs::write(outra.join("nota.txt"), "x").unwrap();
        let pedir = |argumentos: &[&str], pasta| arquivo_pedido(argumentos, pasta);

        let inteiro = pagina.to_str().unwrap();
        assert_eq!(
            pedir(&["qoto.exe", "página 1.html"], &outra),
            Some(pagina.clone())
        );
        assert_eq!(pedir(&["qoto.exe", inteiro], &pasta), Some(pagina.clone()));
        assert_eq!(
            pedir(&["qoto.exe", "--algo", "nota.txt", inteiro], &outra),
            Some(pagina.clone())
        );
        // Outra pasta, tipo recusado, pasta com nome de página, o próprio programa e nada.
        assert_eq!(pedir(&["qoto.exe", "página 1.html"], &pasta), None);
        assert_eq!(pedir(&["qoto.exe", "nota.txt"], &outra), None);
        assert_eq!(pedir(&["qoto.exe", "pasta.html"], &outra), None);
        assert_eq!(pedir(&[inteiro], &outra), None);
        assert_eq!(pedir(&[], &outra), None);
        fs::remove_dir_all(pasta).unwrap();
    }

    #[test]
    fn origem_so_da_web() {
        assert_eq!(origem("https://Site.com:8443/a?b"), "https://site.com:8443");
        assert_eq!(origem("https://u:s@site.com/"), "https://site.com");
        assert_eq!(origem("blob:https://site.com/uuid"), "https://site.com");
        for nada in [
            "about:blank",
            "data:text/html,x",
            "file:///c:/x",
            "",
            "mailto:a@b",
        ] {
            assert_eq!(origem(nada), "", "{nada}");
        }
    }

    #[test]
    fn destino_respeita_a_aba_local() {
        let (minha, outra) = (maquina_local("a"), maquina_local("b"));
        let (na_minha, na_outra) = (
            format!("https://{minha}/x.html"),
            format!("https://{outra}/"),
        );
        let ver = |url: &str| destino(url, Some(&minha));
        assert_eq!(ver(&na_minha), Destino::Aqui);
        assert_eq!(ver("https://site.com/"), Destino::AbaComum);
        for ruim in [
            na_outra.as_str(),
            &na_minha.replace("https", "http"),
            &format!("https://{minha}:8443/"),
            &format!("https://{minha}./"),
            "file:///c:/x",
            "data:text/html,x",
        ] {
            assert_eq!(ver(ruim), Destino::Nenhum, "{ruim}");
        }
        // Um site comum não entra em HTML local nenhum.
        assert_eq!(destino(&na_minha, None), Destino::Nenhum);
        assert_eq!(destino("https://site.com/", None), Destino::Aqui);
        assert_eq!(destino("about:blank", None), Destino::Aqui);
        assert_eq!(destino("about:settings", None), Destino::Nenhum);
        assert_eq!(destino("http://tauri.localhost/", None), Destino::Nenhum);
        assert_eq!(
            destino("tel:1", None),
            Destino::OutroPrograma("tel:1".into())
        );
    }

    #[test]
    fn documento_so_abre_para_o_dono() {
        let doc = "blob:https://banco.com/3f2a#page=2";
        assert!(documento_proprio(doc, "https://banco.com/conta?x=1", None));
        // Um documento que abre outro.
        assert!(documento_proprio(doc, "blob:https://banco.com/77", None));
        for (url, quem) in [
            (doc, "https://outro.com/"),
            (doc, "http://banco.com/"),
            (doc, "https://banco.com:8443/"),
            (doc, "about:blank"),
            (doc, ""),
            ("blob:null/3f2a", "about:blank"),
            ("blob:null/3f2a", "blob:null/77"),
            ("https://banco.com/x", "https://banco.com/"),
            ("data:text/html,x", "https://banco.com/"),
        ] {
            assert!(!documento_proprio(url, quem, None), "{url} {quem}");
        }

        let minha = maquina_local("a");
        let meu = format!("blob:https://{minha}/1");
        let pagina = format!("https://{minha}/x.html");
        assert!(documento_proprio(&meu, &pagina, Some(&minha)));
        // Um quadro da internet dentro do HTML local.
        assert!(!documento_proprio(doc, "https://banco.com/", Some(&minha)));
        // Fora daqui, o endereço continua sem abrir.
        assert_eq!(destino(doc, None), Destino::Nenhum);
        assert_eq!(destino(&meu, Some(&minha)), Destino::Nenhum);
    }

    #[test]
    fn so_defeito_de_verdade_vira_erro() {
        use Conteudo::*;
        for (status, conteudo, http, esperado) in [
            (2, Nada, 0, Some("certificado")),
            // O motor pode mostrar uma página em branco no lugar da dele.
            (11, Pagina, 0, Some("sem_internet")),
            (13, Erro, 0, Some("nao_encontrado")),
            (7, Nada, 0, Some("demorou")),
            (12, Nada, 0, Some("falhou")),
            // 404 e 500 com página do próprio site.
            (0, Pagina, 404, None),
            (16, Pagina, 500, None),
            (0, Erro, 404, Some("nao_encontrado")),
            (0, Erro, 500, Some("falhou")),
            // Parou, baixou ou abriu outro programa.
            (9, Nada, 0, None),
            (14, Nada, 0, None),
            (14, Pagina, 200, None),
            (10, Pagina, 200, None),
            (10, Nada, 0, Some("falhou")),
        ] {
            let veio = defeito(status, conteudo, http);
            assert_eq!(veio, esperado, "{status} {conteudo:?} {http}");
        }
    }

    #[test]
    fn link_externo_nao_carrega_argumento() {
        assert_eq!(externo("tel:+5511").unwrap(), "tel:+5511");
        assert_eq!(
            externo("mailto:a@b.c?subject=oi").unwrap(),
            "mailto:a@b.c?subject=oi"
        );
        assert_eq!(
            externo("ZOOMMTG://x\" --mau \\\\s\\x'é").unwrap(),
            "zoommtg://x%22%20--mau%20%5C%5Cs%5Cx%27%C3%A9"
        );
        for ruim in [
            "javascript:alert(1)",
            "file:///c:/windows/system32/calc.exe",
            "https://site.com",
            "SHELL:startup",
            "ms-msdt:/id PCWDiagnostic",
            "search-ms:query=x",
            "edge://crash",
            "sem dois pontos",
            "1x:a",
            ":a",
            r"\\servidor\x:a",
        ] {
            assert!(externo(ruim).is_none(), "{ruim}");
        }
        assert!(externo(&format!("tel:{}", "1".repeat(3000))).is_none());
    }

    #[test]
    fn endereco_local_vai_e_volta() {
        let pasta = pasta_de_teste("vai-e-volta");
        let nome = "meu site/página #1 100%.html";
        fs::create_dir_all(pasta.join("meu site")).unwrap();
        fs::write(pasta.join(nome), "x").unwrap();
        let endereco = endereco_local("m", nome);
        assert_eq!(
            endereco,
            "https://m/meu%20site/p%C3%A1gina%20%231%20100%25.html"
        );
        // O motor passa o endereço pela mesma leitura antes de pedir o arquivo.
        let lido = Url::parse(&endereco).unwrap();
        assert_eq!(
            arquivo_local(&pasta, lido.path()),
            Some(pasta.join(nome).canonicalize().unwrap())
        );
    }

    #[test]
    fn local_nao_sai_da_pasta() {
        let pasta = pasta_de_teste("nao-sai");
        let dentro = pasta.join("dentro");
        fs::create_dir_all(dentro.join("sub")).unwrap();
        fs::write(pasta.join("segredo.txt"), "x").unwrap();
        fs::write(dentro.join("index.html"), "x").unwrap();
        fs::write(dentro.join("sub/index.html"), "x").unwrap();
        for bom in ["/", "", "/index.html", "//index.html", "/sub", "/sub/"] {
            assert!(arquivo_local(&dentro, bom).is_some(), "{bom}");
        }
        for ruim in [
            "/../segredo.txt",
            "/%2e%2e/segredo.txt",
            "/..%2fsegredo.txt",
            "/..%5Csegredo.txt",
            "/sub/../../segredo.txt",
            "/index.html%00.png",
            "/index.html::$DATA",
            "/index.html.",
            "/index.html%20",
            "/C:/Windows/win.ini",
            "/%5C%5Cservidor/x",
            "/con",
            "/nul.html",
            "/nao-existe.html",
            "/index.html%",
            "/index.html%zz",
            "/%FF",
        ] {
            assert!(arquivo_local(&dentro, ruim).is_none(), "{ruim}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn local_nao_segue_atalho_para_fora() {
        use std::os::unix::fs::symlink;
        let pasta = pasta_de_teste("atalho");
        let dentro = pasta.join("dentro");
        fs::create_dir_all(&dentro).unwrap();
        fs::write(pasta.join("segredo.txt"), "x").unwrap();
        // Vizinha com o mesmo começo de nome: comparar texto deixaria passar.
        fs::create_dir_all(pasta.join("dentro-nao")).unwrap();
        fs::write(pasta.join("dentro-nao/index.html"), "x").unwrap();
        symlink(pasta.join("segredo.txt"), dentro.join("a.txt")).unwrap();
        symlink(&pasta, dentro.join("tudo")).unwrap();
        symlink(pasta.join("dentro-nao"), dentro.join("vizinha")).unwrap();
        for ruim in [
            "/a.txt",
            "/tudo/segredo.txt",
            "/vizinha",
            "/vizinha/index.html",
        ] {
            assert!(arquivo_local(&dentro, ruim).is_none(), "{ruim}");
        }
    }

    #[test]
    fn trecho_do_video() {
        for (cabecalho, esperado) in [
            ("bytes=0-", Trecho::Parte(0, 99)),
            ("bytes=10-19", Trecho::Parte(10, 19)),
            ("bytes=90-500", Trecho::Parte(90, 99)),
            ("bytes=-10", Trecho::Parte(90, 99)),
            ("bytes=-500", Trecho::Parte(0, 99)),
            ("bytes=100-", Trecho::Impossivel),
            ("bytes=5-2", Trecho::Inteiro),
            ("bytes=a-b", Trecho::Inteiro),
            ("bytes=0-1,3-4", Trecho::Inteiro),
            ("linhas=1-2", Trecho::Inteiro),
            ("", Trecho::Inteiro),
        ] {
            assert_eq!(trecho(cabecalho, 100), esperado, "{cabecalho}");
        }
        assert_eq!(trecho("bytes=0-", 0), Trecho::Impossivel);
        let filme = 100 * PEDACO;
        assert_eq!(trecho("bytes=0-", filme), Trecho::Parte(0, PEDACO - 1));
        assert_eq!(
            trecho(&format!("bytes={}-", filme - 5), filme),
            Trecho::Parte(filme - 5, filme - 1)
        );
        assert_eq!(
            trecho("bytes=18446744073709551615-", 100),
            Trecho::Impossivel
        );
    }

    #[test]
    fn serve_arquivo_e_pedacos() {
        let pasta = pasta_de_teste("serve");
        let grave = |nome: &str, bytes: &[u8]| fs::write(pasta.join(nome), bytes).unwrap();
        grave("a.html", "<p>ação".as_bytes());
        grave("velho.html", b"<p>a\xe7\xe3o");
        grave("v.mp4", b"0123456789");
        let pedir = |nome: &str, metodo: &str, faixa: &str| {
            servir(&pasta, &format!("https://m/{nome}"), metodo, faixa)
        };
        let tem = |r: &Resposta, linha: &str| r.cabecalhos.lines().any(|l| l == linha);

        let r = pedir("a.html?x=1#y", "GET", "");
        assert_eq!(r.codigo, 200);
        assert_eq!(r.corpo, "<p>ação".as_bytes());
        assert!(tem(&r, "Content-Type: text/html; charset=utf-8"));
        assert!(tem(&r, "Cross-Origin-Resource-Policy: same-origin"));
        // Outras letras: quem decide é o motor.
        assert!(tem(
            &pedir("velho.html", "GET", ""),
            "Content-Type: text/html"
        ));

        let r = pedir("v.mp4", "GET", "bytes=2-4");
        assert_eq!((r.codigo, r.corpo.as_slice()), (206, &b"234"[..]));
        assert!(tem(&r, "Content-Range: bytes 2-4/10") && tem(&r, "Content-Length: 3"));
        let r = pedir("v.mp4", "HEAD", "");
        assert!(r.codigo == 200 && r.corpo.is_empty() && tem(&r, "Content-Length: 10"));
        let r = pedir("v.mp4", "GET", "bytes=10-");
        assert!(r.codigo == 416 && tem(&r, "Content-Range: bytes */10"));

        assert_eq!(pedir("nada.html", "GET", "").codigo, 404);
        assert_eq!(pedir("%2e%2e/serve/a.html", "GET", "").codigo, 404);
        assert_eq!(pedir("a.html", "POST", "").codigo, 405);
    }

    #[test]
    fn so_o_aperto_conta_como_clique() {
        // Esquerdo, direito, do meio e dedo. A metade de cima traz outro dado.
        for w in [0x0201, 0x0204, 0x0207, 0x0246, 0x0005_0246] {
            assert!(e_clique(w), "{w:#x}");
        }
        // Janela criada, fechada, e botão lateral.
        for w in [0x0001, 0x0002, 0x020B, 0x0201_0002] {
            assert!(!e_clique(w), "{w:#x}");
        }
    }

    #[test]
    fn tecla_segurada_conta_uma_vez() {
        let mut teclado = Teclado::default();
        let vezes = [false, true, true, false, true].map(|a| teclado.ver(a));
        assert_eq!(vezes, [0, 1, 1, 1, 2]);
        // O Enter que respondeu a pergunta anterior.
        teclado.ver(false);
        teclado.esquecer(true);
        assert_eq!(teclado.ver(true), 2);
        teclado.ver(false);
        assert_eq!(teclado.ver(true), 3);
    }

    #[test]
    fn pergunta_velha_nao_aparece() {
        let quando = Instant::now();
        let volta = Volta { cliques: 5, quando };
        let depois = |ms| quando + Duration::from_millis(ms);
        assert!(volta.recente(5, depois(50)));
        assert!(volta.recente(5, depois(2_999)));
        assert!(!volta.recente(5, depois(3_000)));
        // A pessoa clicou na página: o que vier agora é novo.
        assert!(!volta.recente(6, depois(50)));
    }

    #[test]
    fn arquivo_enorme_nao_enche_a_memoria() {
        let pasta = pasta_de_teste("enorme");
        // Só o tamanho: o disco não guarda os zeros.
        let filme = File::create(pasta.join("f.mp4")).unwrap();
        filme.set_len(MAXIMO_RESPOSTA * 4).unwrap();
        // Aberto, o Windows não deixaria apagar a pasta no fim.
        drop(filme);
        let pedir = |metodo: &str, faixa: &str| servir(&pasta, "https://m/f.mp4", metodo, faixa);
        assert_eq!(pedir("GET", "").codigo, 413);
        assert_eq!(pedir("HEAD", "").codigo, 200);
        let r = pedir("GET", "bytes=5-");
        assert_eq!((r.codigo, r.corpo.len() as u64), (206, PEDACO));
        let fim = format!("bytes=0-{}", MAXIMO_RESPOSTA * 3);
        assert_eq!(pedir("GET", &fim).corpo.len() as u64, MAXIMO_RESPOSTA);
        fs::remove_dir_all(pasta).unwrap();
    }

    #[test]
    fn historico_do_motor_vira_duas_listas() {
        let entradas = |urls: &[&str]| -> Vec<Value> {
            urls.iter()
                .map(|u| serde_json::json!({ "url": u }))
                .collect()
        };
        let lista = entradas(&[
            "about:blank",
            "https://a.com/",
            "https://b.com/",
            "https://c.com/",
            "https://d.com/",
            "file:///c:/x",
            "https://e.com/",
        ]);
        let historico = serde_json::json!({ "currentIndex": 3, "entries": lista });
        let (antes, adiante) = enderecos(&historico);
        assert_eq!(antes, ["https://a.com/", "https://b.com/"]);
        // O próximo a avançar é o último.
        assert_eq!(adiante, ["https://e.com/", "https://d.com/"]);
        assert_eq!(enderecos(&Value::Null), (vec![], vec![]));
    }

    #[test]
    fn freio_solta_com_clique_ou_descanso() {
        let inicio = Instant::now();
        let em = |s| inicio + Duration::from_secs(s);
        let mut f = Freio::novo(1, Duration::from_secs(6));
        assert!(f.passa(0, em(0)));
        // Quem insiste não descansa.
        assert!(!f.passa(0, em(5)) && !f.passa(0, em(10)) && !f.passa(0, em(15)));
        assert!(f.passa(1, em(16)));
        assert!(!f.passa(1, em(16)));
        assert!(f.passa(1, em(23)));
    }

    #[test]
    fn corte_respeita_as_letras() {
        assert_eq!(cortar("ação".into(), 2), "aç");
        assert_eq!(cortar("ação".into(), 9), "ação");
    }

    fn pasta_de_teste(nome: &str) -> PathBuf {
        let pasta = std::env::temp_dir().join(format!("qoto-regras-{}-{nome}", std::process::id()));
        let _ = fs::remove_dir_all(&pasta);
        fs::create_dir_all(&pasta).unwrap();
        pasta.canonicalize().unwrap()
    }

    #[test]
    fn da_rolagem_so_passam_tres_palavras() {
        let r = |valor: Value| sentido(&json!({ "result": { "value": valor } }));
        assert_eq!(r(json!("baixo")), Some("baixo"));
        assert_eq!(r(json!("cima")), Some("cima"));
        assert_eq!(r(json!("topo")), Some("topo"));
        for ruim in [
            json!(""),
            json!("BAIXO"),
            json!("baixo "),
            json!(1),
            json!(["baixo"]),
            Value::Null,
        ] {
            assert_eq!(r(ruim.clone()), None, "{ruim}");
        }
        assert_eq!(sentido(&json!({ "exceptionDetails": {} })), None);
        assert_eq!(sentido(&Value::Null), None);
    }
}
