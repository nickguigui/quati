//! Player de HTML: cada arquivo aberto vira uma pasta própria do app.

use crate::{Erro, Resultado, pacote};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Once,
};

/// O começo do nome das pastas que ainda não valem, ou que já não valem mais.
const PROVISORIA: &str = ".";

/// Quanto um arquivo pode ocupar. Contam os bytes que saem, não o que o .zip declara.
#[derive(Debug, Clone, Copy)]
pub struct Limites {
    pub por_arquivo: u64,
    pub total: u64,
    pub quantidade: usize,
    /// Quantas vezes o conteúdo pode ser maior que o .zip. Vale a partir de `folga`.
    pub razao: u64,
    pub folga: u64,
}

const MB: u64 = 1024 * 1024;

impl Default for Limites {
    fn default() -> Self {
        Self {
            por_arquivo: 100 * MB,
            total: 300 * MB,
            quantidade: 5_000,
            razao: 100,
            folga: 10 * MB,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Importado {
    /// 32 letras e números em hexadecimal, sorteados. Vira o endereço da página.
    pub id: String,
    /// Página inicial, relativa à pasta e com `/`.
    pub inicio: String,
}

/// A pasta onde ficam os arquivos HTML da pessoa.
pub struct Acervo {
    pasta: PathBuf,
    limites: Limites,
    sobras: Once,
}

impl Acervo {
    pub fn novo(pasta: PathBuf, limites: Limites) -> Self {
        Self {
            pasta,
            limites,
            sobras: Once::new(),
        }
    }

    /// Copia ou extrai `origem`. `nome` é o original e só serve para saber o tipo.
    pub fn importar(&self, origem: &Path, nome: &str) -> Resultado<Importado> {
        let zip = match extensao(nome).as_str() {
            "html" | "htm" => false,
            "zip" => true,
            _ => return Err(Erro::ArquivoRecusado),
        };
        fs::create_dir_all(&self.pasta)?;
        self.sobras.call_once(|| self.limpar_sobras());

        let id = sortear()?;
        let provisoria = self.pasta.join(format!("{PROVISORIA}{id}"));
        fs::create_dir(&provisoria)?;
        let resultado = if zip {
            pacote::extrair(origem, &provisoria, &self.limites)
        } else {
            copiar_html(origem, &provisoria, self.limites.por_arquivo)
        }
        // Só aqui a pasta passa a valer: ou está inteira, ou não existe.
        .and_then(|inicio| {
            fs::rename(&provisoria, self.pasta.join(&id))?;
            Ok(Importado { id, inicio })
        });
        if resultado.is_err() {
            let _ = fs::remove_dir_all(&provisoria);
        }
        resultado
    }

    pub fn pasta(&self, id: &str) -> Resultado<PathBuf> {
        let pasta = self.pasta.join(conferir_id(id)?);
        if !pasta.is_dir() {
            return Err(Erro::NaoEncontrado);
        }
        Ok(pasta)
    }

    /// Sai da lista na hora. Se o sistema não deixar apagar tudo agora, vira sobra.
    pub fn remover(&self, id: &str) -> Resultado<()> {
        let pasta = match self.pasta(id) {
            Err(Erro::NaoEncontrado) => return Ok(()),
            outro => outro?,
        };
        let morta = self.pasta.join(format!("{PROVISORIA}{id}"));
        fs::rename(&pasta, &morta)?;
        let _ = fs::remove_dir_all(&morta);
        Ok(())
    }

    /// Pastas de uma importação interrompida, por exemplo quando o app fecha no meio.
    fn limpar_sobras(&self) {
        let Ok(itens) = fs::read_dir(&self.pasta) else {
            return;
        };
        for item in itens.flatten() {
            if item.file_name().to_string_lossy().starts_with(PROVISORIA) {
                let _ = fs::remove_dir_all(item.path());
            }
        }
    }
}

/// O `id` vira caminho e endereço, então só passa o formato exato.
fn conferir_id(id: &str) -> Resultado<&str> {
    let certo = id.len() == 32 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'));
    certo.then_some(id).ok_or(Erro::NaoEncontrado)
}

fn sortear() -> Resultado<String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|e| Erro::Interno(e.to_string()))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

pub(crate) fn extensao(nome: &str) -> String {
    nome.rsplit_once('.')
        .map_or_else(String::new, |(_, e)| e.trim().to_ascii_lowercase())
}

fn copiar_html(origem: &Path, pasta: &Path, limite: u64) -> Resultado<String> {
    const INICIO: &str = "index.html";
    let mut de = File::open(origem)?;
    let mut para = File::create_new(pasta.join(INICIO))?;
    copiar(&mut de, &mut para, limite, Erro::Interno)?.ok_or(Erro::ArquivoGrande)?;
    Ok(INICIO.to_owned())
}

/// Copia contando os bytes. `None` se passar do limite, sem gravar além dele.
/// `ao_ler` separa arquivo de origem com defeito de disco cheio no destino.
pub(crate) fn copiar(
    de: &mut impl Read,
    para: &mut impl Write,
    limite: u64,
    ao_ler: impl Fn(String) -> Erro,
) -> Resultado<Option<u64>> {
    let mut bloco = vec![0; 64 * 1024];
    let mut total = 0;
    loop {
        let lidos = de.read(&mut bloco).map_err(|e| ao_ler(e.to_string()))?;
        if lidos == 0 {
            return Ok(Some(total));
        }
        total += lidos as u64;
        if total > limite {
            return Ok(None);
        }
        para.write_all(&bloco[..lidos])?;
    }
}

#[cfg(test)]
pub(crate) mod testes {
    use super::*;
    use tempfile::TempDir;

    pub fn acervo(limites: Limites) -> (Acervo, TempDir) {
        let pasta = tempfile::tempdir().unwrap();
        (Acervo::novo(pasta.path().join("html"), limites), pasta)
    }

    /// Tudo o que há na pasta do app, para provar que nada ficou pela metade.
    pub fn itens(pasta: &TempDir) -> Vec<String> {
        fs::read_dir(pasta.path().join("html"))
            .map(|d| {
                d.map(|i| i.unwrap().file_name().into_string().unwrap())
                    .collect()
            })
            .unwrap_or_default()
    }

    #[test]
    fn html_simples_vai_para_pasta_propria() {
        let (a, pasta) = acervo(Limites::default());
        let origem = pasta.path().join("copia.tmp");
        fs::write(&origem, "<h1>oi</h1>").unwrap();
        let um = a.importar(&origem, "../../Meu Jogo.HTML").unwrap();
        let dois = a.importar(&origem, "x.htm").unwrap();
        assert_ne!(um.id, dois.id);
        assert_eq!(um.inicio, "index.html");
        let salvo = a.pasta(&um.id).unwrap().join("index.html");
        assert_eq!(fs::read_to_string(salvo).unwrap(), "<h1>oi</h1>");

        a.remover(&um.id).unwrap();
        a.remover(&um.id).unwrap();
        assert!(matches!(a.pasta(&um.id), Err(Erro::NaoEncontrado)));
        assert_eq!(itens(&pasta), [dois.id]);
    }

    #[test]
    fn recusa_outros_tipos_e_arquivo_grande() {
        let (a, pasta) = acervo(Limites {
            por_arquivo: 10,
            ..Default::default()
        });
        let origem = pasta.path().join("x");
        fs::write(&origem, "12345678901").unwrap();
        for nome in ["x.exe", "x", "html", "x.html.apk", ""] {
            assert!(
                matches!(a.importar(&origem, nome), Err(Erro::ArquivoRecusado)),
                "{nome}"
            );
        }
        assert!(matches!(
            a.importar(&origem, "x.html"),
            Err(Erro::ArquivoGrande)
        ));
        assert!(itens(&pasta).is_empty());
    }

    #[test]
    fn id_nunca_vira_outro_caminho() {
        let (a, pasta) = acervo(Limites::default());
        fs::create_dir_all(pasta.path().join("html")).unwrap();
        for ruim in [
            "",
            ".",
            "..",
            "../fora",
            &"A".repeat(32),
            &format!("../{}", "a".repeat(29)),
        ] {
            assert!(a.pasta(ruim).is_err(), "{ruim}");
            assert!(a.remover(ruim).is_ok());
        }
        assert!(pasta.path().join("html").is_dir());
    }

    #[test]
    fn sobra_de_importacao_interrompida_sai() {
        let (a, pasta) = acervo(Limites::default());
        let sobra = pasta.path().join("html/.0123/dentro");
        fs::create_dir_all(sobra).unwrap();
        let origem = pasta.path().join("x");
        fs::write(&origem, "oi").unwrap();
        let i = a.importar(&origem, "x.html").unwrap();
        assert_eq!(itens(&pasta), [i.id]);
    }
}
