//! O MP3 da pessoa no lugar de um som do app. Vale o conteúdo do arquivo, e não o nome dele.

use crate::{
    Erro, Resultado,
    texto::{MAX_TITULO, limpar},
};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::{self, Read},
    path::{Path, PathBuf},
};

const MAXIMO: u64 = 1024 * 1024;

/// O som, e ao lado o nome dele. Cada um com o de antes, até a interface tocar o novo.
const PARTES: [(&str, &str); 2] = [("mp3", "mp3.antes"), ("nome", "nome.antes")];

/// Os sons que a pessoa pode trocar. Vira nome de arquivo, e por isso é uma lista fechada.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Tipo {
    AbasAbrir,
    AbasFechar,
    Menus,
    Botoes,
    Chaves,
    Tema,
}

impl Tipo {
    const TODOS: [Self; 6] = [
        Self::AbasAbrir,
        Self::AbasFechar,
        Self::Menus,
        Self::Botoes,
        Self::Chaves,
        Self::Tema,
    ];

    fn texto(self) -> &'static str {
        match self {
            Self::AbasAbrir => "abas_abrir",
            Self::AbasFechar => "abas_fechar",
            Self::Menus => "menus",
            Self::Botoes => "botoes",
            Self::Chaves => "chaves",
            Self::Tema => "tema",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Som {
    pub tipo: Tipo,
    /// O nome original, só para mostrar.
    pub nome: String,
}

/// A pasta dos sons da pessoa. Quem não está nela usa o som do app.
pub struct Sons {
    pasta: PathBuf,
}

impl Sons {
    pub fn novo(pasta: PathBuf) -> Self {
        Self { pasta }
    }

    fn caminho(&self, tipo: Tipo, final_: &str) -> PathBuf {
        self.pasta.join(format!("{}.{final_}", tipo.texto()))
    }

    /// Copia para o app. Se der errado, o som de antes continua.
    pub fn guardar(&self, tipo: Tipo, origem: &Path, nome: &str) -> Resultado<Som> {
        let mut dados = Vec::new();
        File::open(origem)?
            .take(MAXIMO + 1)
            .read_to_end(&mut dados)?;
        if dados.len() as u64 > MAXIMO {
            return Err(Erro::ArquivoGrande);
        }
        if !e_mp3(&dados) {
            return Err(Erro::ArquivoRecusado);
        }
        let som = Som {
            tipo,
            nome: limpar(nome, MAX_TITULO),
        };
        fs::create_dir_all(&self.pasta)?;
        let (novo, do_nome) = (self.caminho(tipo, "novo"), self.caminho(tipo, "nome"));
        fs::write(&novo, dados).inspect_err(|_| {
            let _ = fs::remove_file(&novo);
        })?;
        for (este, antes) in PARTES {
            self.mover(tipo, este, antes)?;
        }
        if let Err(e) = fs::rename(&novo, self.caminho(tipo, "mp3")) {
            let _ = fs::remove_file(novo);
            self.remover(tipo, true)?;
            return Err(e.into());
        }
        // Sem espaço para o nome, melhor nenhum do que o do som de antes.
        if fs::write(&do_nome, &som.nome).is_err() {
            let _ = fs::remove_file(do_nome);
        }
        Ok(som)
    }

    pub fn ler(&self, tipo: Tipo) -> Resultado<Vec<u8>> {
        match fs::read(self.caminho(tipo, "mp3")) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => Err(Erro::NaoEncontrado),
            outro => Ok(outro?),
        }
    }

    pub fn listar(&self) -> Vec<Som> {
        Tipo::TODOS
            .into_iter()
            .filter(|t| self.caminho(*t, "mp3").is_file())
            .map(|tipo| Som {
                tipo,
                nome: fs::read_to_string(self.caminho(tipo, "nome")).unwrap_or_default(),
            })
            .collect()
    }

    /// Volta ao som do app. `recusado`: a interface não aceitou o último que entrou, e volta o de antes.
    pub fn remover(&self, tipo: Tipo, recusado: bool) -> Resultado<Vec<Som>> {
        for (este, antes) in PARTES {
            if !recusado {
                apagar(&self.caminho(tipo, antes))?;
            }
            self.mover(tipo, antes, este)?;
        }
        Ok(self.listar())
    }

    /// Sem o que mover, o destino também fica vazio.
    fn mover(&self, tipo: Tipo, de: &str, para: &str) -> io::Result<()> {
        let para = self.caminho(tipo, para);
        match fs::rename(self.caminho(tipo, de), &para) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => apagar(&para),
            outro => outro,
        }
    }
}

/// O que já não existe está apagado.
fn apagar(caminho: &Path) -> io::Result<()> {
    match fs::remove_file(caminho) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        outro => outro,
    }
}

/// Dois quadros de MP3 seguidos, logo no começo ou depois da etiqueta com nome e capa. Quem toca ainda
/// confere o resto.
fn e_mp3(dados: &[u8]) -> bool {
    let depois_da_etiqueta = || {
        let mut som = dados.get(tamanho_da_etiqueta(dados)?..)?;
        while let [0, resto @ ..] = som {
            som = resto;
        }
        let segundo = som.get(tamanho_do_quadro(som)?..)?;
        segundo.get(..tamanho_do_quadro(segundo)?)
    };
    depois_da_etiqueta().is_some()
}

/// A etiqueta ID3, que guarda o tamanho em quatro bytes de sete bits. `None` se estiver fora da norma: o
/// navegador não a pularia, e abriria um áudio bem maior do que o conferido.
fn tamanho_da_etiqueta(dados: &[u8]) -> Option<usize> {
    let [b'I', b'D', b'3', versao, revisao, marcas, a, b, c, d, ..] = *dados else {
        return Some(0);
    };
    if versao == 0xFF || revisao == 0xFF || (a | b | c | d) > 0x7F {
        return None;
    }
    let tamanho = [a, b, c, d]
        .iter()
        .fold(0, |soma, x| soma << 7 | usize::from(*x));
    let rodape = if marcas & 0x10 != 0 { 10 } else { 0 };
    Some(10 + tamanho + rodape)
}

/// Quantos bytes tem o quadro que começa aqui. `None` se não for um quadro de MP3.
fn tamanho_do_quadro(dados: &[u8]) -> Option<usize> {
    const KBPS_1: [usize; 14] = [
        32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
    ];
    const KBPS_2: [usize; 14] = [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    let [0xFF, b, c, _, ..] = *dados else {
        return None;
    };
    // Onze bits ligados, e a camada III.
    if b & 0xE0 != 0xE0 || (b >> 1) & 3 != 1 {
        return None;
    }
    let (kbps, divide, por_quadro) = match (b >> 3) & 3 {
        3 => (KBPS_1, 1, 144),
        2 => (KBPS_2, 2, 72),
        0 => (KBPS_2, 4, 72),
        _ => return None,
    };
    let kbps = kbps.get(usize::from(c >> 4).checked_sub(1)?)?;
    let hertz = [44_100, 48_000, 32_000].get(usize::from((c >> 2) & 3))? / divide;
    let sobra = usize::from((c >> 1) & 1);
    Some(por_quadro * kbps * 1000 / hertz + sobra)
}

#[cfg(test)]
mod testes {
    use super::*;
    use tempfile::TempDir;

    /// MPEG 1, 128 kbps, 44100 Hz: 417 bytes por quadro.
    fn quadros(quantos: usize) -> Vec<u8> {
        let mut um = vec![0; 417];
        um[..4].copy_from_slice(&[0xFF, 0xFB, 0x90, 0x00]);
        um.repeat(quantos)
    }

    fn com_etiqueta(som: &[u8]) -> Vec<u8> {
        // 257 bytes: 2 vezes 128, mais 1.
        let mut dados = b"ID3\x04\x00\x00\x00\x00\x02\x01".to_vec();
        dados.extend([b'x'; 257]);
        dados.extend(som);
        dados
    }

    struct Cena {
        raiz: TempDir,
        sons: Sons,
    }

    fn cena() -> Cena {
        let raiz = tempfile::tempdir().unwrap();
        let sons = Sons::novo(raiz.path().join("sons"));
        Cena { raiz, sons }
    }

    impl Cena {
        fn guardar(&self, tipo: Tipo, dados: &[u8], nome: &str) -> Resultado<Som> {
            let origem = self.raiz.path().join("copia");
            fs::write(&origem, dados).unwrap();
            self.sons.guardar(tipo, &origem, nome)
        }
    }

    #[test]
    fn guarda_le_lista_e_devolve_o_original() {
        let c = cena();
        assert!(c.sons.listar().is_empty());
        assert!(matches!(c.sons.ler(Tipo::Menus), Err(Erro::NaoEncontrado)));

        let (um, dois) = (quadros(3), com_etiqueta(&quadros(5)));
        c.guardar(Tipo::Tema, &dois, "../sino.mp3").unwrap();
        c.guardar(Tipo::AbasAbrir, &um, "plim\n.mp3").unwrap();
        assert_eq!(c.sons.ler(Tipo::AbasAbrir).unwrap(), um);
        assert_eq!(c.sons.ler(Tipo::Tema).unwrap(), dois);
        assert_eq!(
            serde_json::to_value(c.sons.listar()).unwrap(),
            serde_json::json!([
                { "tipo": "abas_abrir", "nome": "plim .mp3" },
                { "tipo": "tema", "nome": "../sino.mp3" },
            ])
        );

        // Outro no lugar troca o som e o nome.
        c.guardar(Tipo::Tema, &um, "gota.mp3").unwrap();
        assert_eq!(c.sons.ler(Tipo::Tema).unwrap(), um);
        assert_eq!(c.sons.remover(Tipo::AbasAbrir, false).unwrap().len(), 1);
        assert_eq!(
            c.sons.remover(Tipo::AbasAbrir, false).unwrap()[0].nome,
            "gota.mp3"
        );
        assert!(c.sons.remover(Tipo::Tema, false).unwrap().is_empty());
        assert_eq!(fs::read_dir(&c.sons.pasta).unwrap().count(), 0);
    }

    #[test]
    fn vale_o_conteudo_e_nao_o_nome() {
        let c = cena();
        c.guardar(Tipo::Chaves, &quadros(2), "foto.png").unwrap();
        let mut wav = b"RIFF\x24\x08\x00\x00WAVEfmt ".to_vec();
        wav.extend([0; 2000]);
        let trocado = |onde: usize, valor: u8| {
            let mut dados = com_etiqueta(&quadros(3));
            dados[onde] = valor;
            dados
        };
        for (nome, ruim) in [
            ("vazio", Vec::new()),
            ("um byte", vec![0xFF]),
            ("só zeros", vec![0; 5000]),
            ("página", b"<script>alert(1)</script>".repeat(50)),
            ("wav", wav),
            ("um quadro solto", quadros(1)),
            ("cortado no segundo", quadros(2)[..600].to_vec()),
            ("só a etiqueta", com_etiqueta(b"")),
            (
                "etiqueta maior que o arquivo",
                b"ID3\x04\x00\x00\x7F\x7F\x7F\x7F".to_vec(),
            ),
            ("tamanho da etiqueta fora da norma", trocado(8, 0x82)),
            ("versão da etiqueta fora da norma", trocado(3, 0xFF)),
            (
                "camada II",
                quadros(3)
                    .iter()
                    .map(|b| if *b == 0xFB { 0xFD } else { *b })
                    .collect(),
            ),
        ] {
            let r = c.guardar(Tipo::Chaves, &ruim, "som.mp3");
            assert!(matches!(r, Err(Erro::ArquivoRecusado)), "{nome}");
        }
        assert_eq!(
            c.sons.ler(Tipo::Chaves).unwrap(),
            quadros(2),
            "o de antes continua"
        );
        assert_eq!(c.sons.listar()[0].nome, "foto.png");
    }

    #[test]
    fn ate_um_mega() {
        let c = cena();
        let mut dados = quadros(2);
        dados.resize(MAXIMO as usize, 0);
        c.guardar(Tipo::Botoes, &dados, "a.mp3").unwrap();
        dados.push(0);
        let r = c.guardar(Tipo::Botoes, &dados, "b.mp3");
        assert!(matches!(r, Err(Erro::ArquivoGrande)));
        assert_eq!(c.sons.ler(Tipo::Botoes).unwrap().len() as u64, MAXIMO);
    }

    #[test]
    fn recusado_pela_interface_devolve_o_de_antes() {
        let c = cena();
        let nomes = |l: Vec<Som>| l.into_iter().map(|s| s.nome).collect::<Vec<_>>();
        let (a, b) = (quadros(2), quadros(3));

        c.guardar(Tipo::Tema, &a, "a.mp3").unwrap();
        assert!(
            c.sons.remover(Tipo::Tema, true).unwrap().is_empty(),
            "não havia outro"
        );

        c.guardar(Tipo::Tema, &a, "a.mp3").unwrap();
        c.guardar(Tipo::Tema, &b, "b.mp3").unwrap();
        assert_eq!(nomes(c.sons.remover(Tipo::Tema, true).unwrap()), ["a.mp3"]);
        assert_eq!(c.sons.ler(Tipo::Tema).unwrap(), a);
        assert!(
            c.sons.remover(Tipo::Tema, true).unwrap().is_empty(),
            "só um passo"
        );

        // Depois de aceito, o de antes não volta quando a pessoa tira o som.
        c.guardar(Tipo::Tema, &a, "a.mp3").unwrap();
        c.guardar(Tipo::Tema, &b, "b.mp3").unwrap();
        assert!(c.sons.remover(Tipo::Tema, false).unwrap().is_empty());
        c.guardar(Tipo::Tema, &b, "b.mp3").unwrap();
        assert!(c.sons.remover(Tipo::Tema, true).unwrap().is_empty());
        assert_eq!(fs::read_dir(&c.sons.pasta).unwrap().count(), 0);
    }

    #[test]
    fn so_os_seis_tipos() {
        for t in Tipo::TODOS {
            let texto = serde_json::to_value(t).unwrap();
            assert_eq!(texto, t.texto());
            assert_eq!(serde_json::from_value::<Tipo>(texto).unwrap(), t);
        }
        for ruim in ["", "abas", "Tema", "../tema", "tema/..", "tema.mp3"] {
            let r = serde_json::from_value::<Tipo>(ruim.into());
            assert!(r.is_err(), "{ruim}");
        }
    }

    #[test]
    fn todas_as_medidas_de_quadro() {
        // Versão 2, 64 kbps, 22050 Hz, e versão 2.5, 8 kbps, 8000 Hz.
        assert_eq!(tamanho_do_quadro(&[0xFF, 0xF3, 0x80, 0]), Some(208));
        assert_eq!(tamanho_do_quadro(&[0xFF, 0xE3, 0x18, 0]), Some(72));
        assert_eq!(tamanho_do_quadro(&[0xFF, 0xFB, 0x92, 0]), Some(418));
        for ruim in [
            [0xFF, 0xEB, 0x90, 0],
            [0xFF, 0xFB, 0x00, 0],
            [0xFF, 0xFB, 0xF0, 0],
            [0xFF, 0xFB, 0x9C, 0],
        ] {
            assert_eq!(tamanho_do_quadro(&ruim), None, "{ruim:x?}");
        }
    }
}
