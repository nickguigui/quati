//! Extrai um .zip de origem desconhecida.
//!
//! Primeiro confere todos os nomes, sem tocar no disco. Só depois extrai, contando os bytes
//! que saem de verdade.

use crate::{
    Erro, Resultado,
    html::{Limites, copiar, extensao},
    texto::inverte_leitura,
};
use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, BufReader},
    path::Path,
};
use zip::{ZipReadOptions, read::Config, result::ZipError, unstable::read::ZipIterable};

const MAX_PASTAS: usize = 20;
/// Limite do Android e do Windows para um nome.
const MAX_NOME: usize = 255;

/// Extrai em `pasta`, que precisa existir e estar vazia. Devolve a página inicial.
pub fn extrair(origem: &Path, pasta: &Path, limites: &Limites) -> Resultado<String> {
    let mut leitor = BufReader::new(File::open(origem)?);
    let tamanho = fs::metadata(origem)?.len();
    if tamanho > limites.total {
        return Err(Erro::ZipGrande);
    }
    // Este leitor não carrega a lista na memória, então a quantidade é conferida antes.
    let mut lista = ZipIterable::try_new(BufReader::new(File::open(origem)?), Config::default())?;
    if lista.len() > limites.quantidade {
        return Err(Erro::ZipGrande);
    }

    let mut plano = Plano::default();
    for entrada in lista.files()? {
        let entrada = entrada?;
        // O tipo vem do modo do Unix. Vale tudo que não seja arquivo ou pasta comum.
        let tipo = entrada.unix_mode().unwrap_or(0) & 0o170_000;
        if entrada.is_symlink() || !matches!(tipo, 0 | 0o100_000 | 0o040_000) {
            return Err(Erro::ZipPerigoso);
        }
        if entrada.encrypted() {
            return Err(Erro::ZipComSenha);
        }
        // Muito programa grava o nome em UTF-8 sem avisar no cabeçalho.
        let nome = match str::from_utf8(entrada.name_raw()) {
            Ok(nome) => nome.to_owned(),
            Err(_) => entrada.name()?.into_owned(),
        };
        plano.acrescentar(&nome, limites.quantidade)?;
    }
    let inicio = pagina_inicial(&plano.arquivos).ok_or(Erro::ZipSemHtml)?;

    // Um só teto para o total e para a razão, calculado do tamanho real do .zip.
    let mut resta = limites
        .total
        .min(limites.folga.max(tamanho.saturating_mul(limites.razao)));
    let mut caminhos = plano.caminhos.iter();
    for entrada in lista.files()? {
        let entrada = entrada?;
        let Some(caminho) = caminhos.next().ok_or(Erro::ZipInvalido)? else {
            continue;
        };
        let destino = pasta.join(caminho);
        if let Some(dentro) = destino.parent() {
            fs::create_dir_all(dentro)?;
        }
        let mut conteudo = entrada.with_reader(&mut leitor, ZipReadOptions::new())?;
        // `create_new` recusa se o sistema de arquivos achar que o nome já existe.
        let mut arquivo = File::create_new(&destino).map_err(|e| match e.kind() {
            io::ErrorKind::AlreadyExists => Erro::ZipPerigoso,
            _ => e.into(),
        })?;
        let limite = resta.min(limites.por_arquivo);
        resta -= copiar(&mut conteudo, &mut arquivo, limite, |_| Erro::ZipInvalido)?
            .ok_or(Erro::ZipGrande)?;
    }
    Ok(inicio)
}

/// O que vai para o disco, já conferido.
#[derive(Default)]
struct Plano {
    /// Um por entrada do .zip. `None` para pasta e para o que não interessa.
    caminhos: Vec<Option<String>>,
    /// Só os que serão gravados, com `/`.
    arquivos: Vec<String>,
    /// Em minúsculas: no Windows, "A.html" e "a.html" são o mesmo arquivo.
    nomes: HashSet<String>,
    pastas: HashSet<String>,
}

impl Plano {
    fn acrescentar(&mut self, nome: &str, quantidade: usize) -> Resultado<()> {
        // Zip antigo do Windows separa com barra invertida.
        let nome = nome.replace('\\', "/");
        let pasta = nome.ends_with('/');
        let partes: Vec<&str> = nome
            .strip_suffix('/')
            .unwrap_or(&nome)
            .split('/')
            .filter(|p| *p != ".")
            .collect();
        if partes.len() > MAX_PASTAS || !partes.iter().all(|p| nome_seguro(p)) {
            return Err(Erro::ZipPerigoso);
        }
        // Lixo que o macOS põe em todo .zip e que confundiria a página inicial.
        let lixo = partes.first().is_none_or(|p| *p == "__MACOSX")
            || partes.last().is_some_and(|p| *p == ".DS_Store");
        if pasta || lixo {
            self.caminhos.push(None);
            return Ok(());
        }

        let caminho = partes.join("/");
        let chave = caminho.to_lowercase();
        for (i, _) in chave.match_indices('/') {
            let acima = &chave[..i];
            if self.nomes.contains(acima) {
                return Err(Erro::ZipPerigoso);
            }
            if !self.pastas.contains(acima) {
                self.pastas.insert(acima.to_owned());
            }
        }
        if self.pastas.contains(&chave) || !self.nomes.insert(chave) {
            return Err(Erro::ZipPerigoso);
        }
        if self.nomes.len() + self.pastas.len() > quantidade {
            return Err(Erro::ZipGrande);
        }
        self.arquivos.push(caminho.clone());
        self.caminhos.push(Some(caminho));
        Ok(())
    }
}

/// As regras do Windows valem em todo lugar: o mesmo .zip abre igual no celular e no computador.
fn nome_seguro(nome: &str) -> bool {
    const RESERVADOS: &[&str] = &["CON", "PRN", "AUX", "NUL", "CLOCK$", "CONIN$", "CONOUT$"];
    let base = nome
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_uppercase();
    // COM1 e LPT1, também com os números pequenos ¹²³.
    let porta = ["COM", "LPT"].iter().any(|p| {
        base.strip_prefix(p).is_some_and(|n| {
            let mut n = n.chars();
            matches!(n.next(), Some('0'..='9' | '¹' | '²' | '³')) && n.next().is_none()
        })
    });
    // Ponto e espaço no fim somem no Windows. Isso também recusa "..".
    !nome.is_empty()
        && nome.len() <= MAX_NOME
        && !nome.ends_with(['.', ' '])
        && !nome.contains(['<', '>', ':', '"', '|', '?', '*'])
        && !nome.contains(|c: char| c.is_control() || inverte_leitura(c))
        && !RESERVADOS.contains(&base.as_str())
        && !porta
}

/// `index.html` na raiz; senão, o da única pasta; senão, o primeiro HTML, do mais perto da raiz.
fn pagina_inicial(arquivos: &[String]) -> Option<String> {
    let mut raiz = String::new();
    loop {
        let aqui: Vec<&str> = arquivos
            .iter()
            .filter_map(|a| a.strip_prefix(&raiz))
            .collect();
        for nome in ["index.html", "index.htm"] {
            if let Some(a) = aqui.iter().find(|a| a.eq_ignore_ascii_case(nome)) {
                return Some(format!("{raiz}{a}"));
            }
        }
        let pastas: HashSet<&str> = aqui
            .iter()
            .filter_map(|a| a.split_once('/').map(|(pasta, _)| pasta))
            .collect();
        match pastas.iter().next() {
            Some(unica) if pastas.len() == 1 => raiz = format!("{raiz}{unica}/"),
            _ => break,
        }
    }
    arquivos
        .iter()
        .filter(|a| matches!(extensao(a).as_str(), "html" | "htm"))
        .min_by_key(|a| (a.matches('/').count(), a.to_lowercase()))
        .cloned()
}

impl From<ZipError> for Erro {
    fn from(e: ZipError) -> Self {
        match e {
            ZipError::UnsupportedArchive(ZipError::PASSWORD_REQUIRED) => Self::ZipComSenha,
            _ => Self::ZipInvalido,
        }
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::html::{
        Acervo, Importado,
        testes::{acervo, itens},
    };
    use std::io::{Cursor, Write};
    use tempfile::TempDir;
    use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

    const APERTADO: Limites = Limites {
        por_arquivo: 1_000_000,
        total: 3_000_000,
        quantidade: 50,
        razao: 100,
        folga: 500_000,
    };

    fn opcoes() -> SimpleFileOptions {
        SimpleFileOptions::default().compression_method(CompressionMethod::Deflated)
    }

    fn montar(entradas: &[(&str, &[u8])]) -> Vec<u8> {
        let mut z = ZipWriter::new(Cursor::new(Vec::new()));
        for (nome, dados) in entradas {
            z.start_file(*nome, opcoes()).unwrap();
            z.write_all(dados).unwrap();
        }
        z.finish().unwrap().into_inner()
    }

    /// Troca bytes sem passar pelo escritor, que recusa nome repetido e cabeçalho falso.
    fn trocar(mut zip: Vec<u8>, de: &[u8], para: &[u8]) -> Vec<u8> {
        assert_eq!(de.len(), para.len());
        let mut achou = false;
        for i in 0..=zip.len() - de.len() {
            if &zip[i..i + de.len()] == de {
                zip[i..i + de.len()].copy_from_slice(para);
                achou = true;
            }
        }
        assert!(achou);
        zip
    }

    fn importar(a: &Acervo, pasta: &TempDir, zip: &[u8]) -> Resultado<Importado> {
        let origem = pasta.path().join("copia.zip");
        fs::write(&origem, zip).unwrap();
        a.importar(&origem, "site.zip")
    }

    /// Tem que falhar com aquele código, sem deixar nada, nem dentro nem fora da pasta.
    #[track_caller]
    fn recusa(zip: &[u8], codigo: &str) {
        let (a, pasta) = acervo(APERTADO);
        let erro = importar(&a, &pasta, zip).expect_err("deveria recusar");
        assert_eq!(erro.to_string(), codigo);
        assert!(itens(&pasta).is_empty(), "sobrou {:?}", itens(&pasta));
        let fora: Vec<_> = fs::read_dir(pasta.path()).unwrap().collect();
        assert_eq!(fora.len(), 2, "escapou: {fora:?}");
    }

    #[test]
    fn zip_comum_abre_inteiro() {
        let (a, pasta) = acervo(APERTADO);
        let zip = montar(&[
            ("site/", b""),
            ("site/index.html", b"<img src=img/a.png>"),
            ("site/img/a.png", b"png"),
            ("./site/som/a\u{e7}\u{e3}o.mp3", b"mp3"),
            ("__MACOSX/site/._index.html", b"lixo"),
            ("site/.DS_Store", b"lixo"),
        ]);
        let i = importar(&a, &pasta, &zip).unwrap();
        assert_eq!(i.inicio, "site/index.html");
        let dentro = a.pasta(&i.id).unwrap();
        assert_eq!(fs::read(dentro.join("site/img/a.png")).unwrap(), b"png");
        assert_eq!(fs::read(dentro.join("site/som/ação.mp3")).unwrap(), b"mp3");
        assert!(!dentro.join("__MACOSX").exists() && !dentro.join("site/.DS_Store").exists());
        assert_eq!(itens(&pasta), [i.id]);
    }

    #[test]
    fn separador_do_windows_vira_pasta() {
        let (a, pasta) = acervo(APERTADO);
        let zip = trocar(montar(&[("site|index.html", b"oi")]), b"|", b"\\");
        let i = importar(&a, &pasta, &zip).unwrap();
        assert_eq!(i.inicio, "site/index.html");
        assert!(a.pasta(&i.id).unwrap().join("site").is_dir());
    }

    #[test]
    fn nome_que_sai_da_pasta() {
        for nome in [
            "../fora.html",
            "a/../../fora.html",
            "a/..",
            "/fora.html",
            "//servidor/x.html",
            "C:/fora.html",
            "C:fora.html",
            "..\\fora.html",
            "a\\..\\..\\fora.html",
            "\\fora.html",
            "\\\\servidor\\x.html",
            "__MACOSX/../../fora.html",
        ] {
            // Mesmo tamanho para trocar direto nos bytes, sem o escritor mexer no nome.
            let falso = "z".repeat(nome.len());
            let zip = montar(&[("index.html", b"oi"), (&falso, b"fora")]);
            recusa(
                &trocar(zip, falso.as_bytes(), nome.as_bytes()),
                "zip_perigoso",
            );
        }
    }

    #[test]
    fn nome_que_o_windows_trata_diferente() {
        for nome in [
            "con",
            "CON.html",
            "aux.js",
            "a/nul/b.js",
            "Com1.txt",
            "lpt9",
            "com¹.x",
            "nul .js",
            "a.html.",
            "a.html ",
            "a.html:x",
            "a?.js",
            "a*.js",
            "a\u{1}b",
            "a\u{0}.html",
            "a\u{202E}lmth.exe",
            "a//b.html",
        ] {
            recusa(
                &montar(&[("index.html", b"oi"), (nome, b"x")]),
                "zip_perigoso",
            );
        }
        for bom in [
            "console.js",
            "com10.js",
            "auxiliar.css",
            ".htaccess",
            "a b.js",
            "comum",
        ] {
            assert!(nome_seguro(bom), "{bom}");
        }
    }

    #[test]
    fn nomes_que_se_atropelam() {
        recusa(
            &montar(&[("index.html", b"1"), ("INDEX.html", b"2")]),
            "zip_perigoso",
        );
        recusa(
            &montar(&[("ÁGUA.html", b"1"), ("água.html", b"2")]),
            "zip_perigoso",
        );
        recusa(
            &montar(&[("a.html", b"1"), ("a.html/b.js", b"2")]),
            "zip_perigoso",
        );
        recusa(
            &montar(&[("a.html/b.js", b"1"), ("A.html", b"2")]),
            "zip_perigoso",
        );
        let igual = montar(&[("a.html", b"1"), ("b.html", b"2")]);
        recusa(&trocar(igual, b"b.html", b"a.html"), "zip_perigoso");
    }

    #[test]
    fn link_simbolico_e_arquivo_especial() {
        let mut z = ZipWriter::new(Cursor::new(Vec::new()));
        z.start_file("index.html", opcoes()).unwrap();
        z.add_symlink("atalho", "/data/data/app/segredo", opcoes())
            .unwrap();
        recusa(&z.finish().unwrap().into_inner(), "zip_perigoso");

        // Um FIFO: troca o tipo do link (0o120000) nos atributos do diretório central.
        let mut z = ZipWriter::new(Cursor::new(Vec::new()));
        z.start_file("index.html", opcoes()).unwrap();
        z.add_symlink("tubo", "x", opcoes().unix_permissions(0o777))
            .unwrap();
        let zip = z.finish().unwrap().into_inner();
        let modo = |tipo: u32| ((tipo | 0o777) << 16).to_le_bytes();
        recusa(
            &trocar(zip, &modo(0o120_000), &modo(0o010_000)),
            "zip_perigoso",
        );
    }

    #[test]
    fn bomba_por_arquivo_total_quantidade_e_razao() {
        // Não comprime, para a razão não pesar: 1.000.001 bytes em um arquivo só.
        let ruido: Vec<u8> = (0..1_000_001u32)
            .map(|i| (i.wrapping_mul(2_654_435_761) >> 23) as u8)
            .collect();
        recusa(&montar(&[("index.html", &ruido)]), "zip_grande");

        let menor = &ruido[..900_000];
        let quatro = ["index.html", "b", "c", "d"].map(|n| (n, menor));
        recusa(&montar(&quatro), "zip_grande");

        let nomes: Vec<String> = (0..51).map(|i| format!("{i}.html")).collect();
        let muitos: Vec<(&str, &[u8])> = nomes.iter().map(|n| (n.as_str(), &b""[..])).collect();
        recusa(&montar(&muitos), "zip_grande");

        // Entradas de pasta vazia não viram arquivo, mas também contam.
        let nomes: Vec<String> = (0..51).map(|i| format!("{i}/")).collect();
        let mut vazias: Vec<(&str, &[u8])> = vec![("index.html", b"oi")];
        vazias.extend(nomes.iter().map(|n| (n.as_str(), &b""[..])));
        recusa(&montar(&vazias), "zip_grande");

        // Poucos arquivos, muitas pastas.
        let nomes: Vec<String> = (0..10).map(|i| format!("{i}/a/b/c/d/e/x.html")).collect();
        let fundos: Vec<(&str, &[u8])> = nomes.iter().map(|n| (n.as_str(), &b""[..])).collect();
        recusa(&montar(&fundos), "zip_grande");

        // Cabe em todos os limites de tamanho, mas é quase todo ar.
        recusa(&montar(&[("index.html", &vec![0; 900_000])]), "zip_grande");
    }

    #[test]
    fn tamanho_mentiroso_nao_engana() {
        // O cabeçalho diz 5 bytes; saem 900.000.
        let zip = montar(&[("index.html", &vec![0; 900_000])]);
        let zip = trocar(zip, &900_000u32.to_le_bytes(), &5u32.to_le_bytes());
        let (a, pasta) = acervo(APERTADO);
        assert!(importar(&a, &pasta, &zip).is_err());
        assert!(itens(&pasta).is_empty());
    }

    #[test]
    fn conteudo_repetido_conta_toda_vez() {
        // Várias entradas apontam para os mesmos bytes, como na bomba "42.zip" moderna.
        let ruido: Vec<u8> = (0..600_000u32)
            .map(|i| (i.wrapping_mul(2_654_435_761) >> 23) as u8)
            .collect();
        let zip = montar(&[("index.html", &ruido)]);
        let fim = zip.len() - 22;
        let diretorio = u32::from_le_bytes(zip[fim + 16..fim + 20].try_into().unwrap()) as usize;
        let entrada = &zip[diretorio..fim];
        let mut bomba = zip[..diretorio].to_vec();
        for i in 0..10u8 {
            let mut copia = entrada.to_vec();
            copia[46] = b'a' + i;
            bomba.extend(copia);
        }
        let mut rodape = zip[fim..].to_vec();
        rodape[8..10].copy_from_slice(&10u16.to_le_bytes());
        rodape[10..12].copy_from_slice(&10u16.to_le_bytes());
        rodape[12..16].copy_from_slice(&(entrada.len() as u32 * 10).to_le_bytes());
        bomba.extend(rodape);
        recusa(&bomba, "zip_grande");
    }

    #[test]
    fn zip_estragado_vazio_ou_sem_html() {
        recusa(b"PK\x03\x04 isto nao e um zip", "zip_invalido");
        recusa(b"", "zip_invalido");
        recusa(&montar(&[]), "zip_sem_html");
        recusa(
            &montar(&[("leia.txt", b"oi"), ("a/b.js", b"")]),
            "zip_sem_html",
        );

        let zip = montar(&[("index.html", b"conteudo que nao vai bater")]);
        recusa(&zip[..zip.len() - 30], "zip_invalido");
        // Um byte do conteúdo trocado: a soma de verificação não bate mais.
        let mut zip = montar(&[("index.html", b"conteudo que nao vai bater")]);
        zip[45] ^= 0xFF;
        recusa(&zip, "zip_invalido");
    }

    #[test]
    fn zip_com_senha() {
        use zip::unstable::write::FileOptionsExt;
        let mut z = ZipWriter::new(Cursor::new(Vec::new()));
        let fechado = opcoes().with_deprecated_encryption(b"1234").unwrap();
        z.start_file("index.html", fechado).unwrap();
        z.write_all(b"oi").unwrap();
        recusa(&z.finish().unwrap().into_inner(), "zip_com_senha");
    }

    #[test]
    fn bytes_ao_acaso_nunca_derrubam() {
        let bom = montar(&[
            ("index.html", b"<h1>oi</h1>"),
            ("a/b.css", b"b{}"),
            ("c.js", b"1"),
        ]);
        let (a, pasta) = acervo(APERTADO);
        let mut sorte = 1u32;
        let mut proximo = |max: usize| {
            sorte = sorte.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (sorte >> 8) as usize % max
        };
        for _ in 0..3_000 {
            let mut zip = bom.clone();
            for _ in 0..=proximo(4) {
                let onde = proximo(zip.len());
                zip[onde] = proximo(256) as u8;
            }
            if let Ok(i) = importar(&a, &pasta, &zip) {
                a.remover(&i.id).unwrap();
            }
            assert!(itens(&pasta).is_empty());
        }
    }

    #[test]
    fn acha_a_pagina_inicial() {
        for (arquivos, certo) in [
            (
                &["b.html", "x/index.html", "Index.HTML"][..],
                Some("Index.HTML"),
            ),
            (
                &["leia.txt", "site/a.html", "site/index.html"],
                Some("site/index.html"),
            ),
            (&["a/b/index.htm", "a/b/c.js"], Some("a/b/index.htm")),
            (&["a/index.html", "b/index.html", "z.html"], Some("z.html")),
            (&["b/x.html", "a/y.htm"], Some("a/y.htm")),
            (&["a.js", "b/c.css"], None),
            (&[], None),
        ] {
            let lista: Vec<String> = arquivos.iter().map(|a| a.to_string()).collect();
            assert_eq!(pagina_inicial(&lista).as_deref(), certo, "{arquivos:?}");
        }
    }
}
