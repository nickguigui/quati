//! Escolhas da pessoa que não são funções de ligar e desligar.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Idioma {
    #[default]
    #[serde(rename = "sistema")]
    Sistema,
    #[serde(rename = "pt-BR")]
    PtBr,
    #[serde(rename = "en")]
    En,
    #[serde(rename = "es")]
    Es,
    #[serde(rename = "fr")]
    Fr,
    #[serde(rename = "de")]
    De,
    #[serde(rename = "ru")]
    Ru,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Busca {
    #[default]
    DuckDuckGo,
    Google,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Animacoes {
    #[default]
    Completas,
    Reduzidas,
    Desligadas,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Modo {
    #[default]
    Navegador,
    Player,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tema {
    /// Segue o aparelho.
    #[default]
    Sistema,
    Claro,
    Escuro,
    /// Escuro só dentro da `Noite`.
    Horario,
}

/// Minuto do dia, de 0 a 1439.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "u16", into = "u16")]
pub struct Minuto(u16);

impl TryFrom<u16> for Minuto {
    type Error = &'static str;

    fn try_from(minuto: u16) -> Result<Self, Self::Error> {
        if minuto < 24 * 60 {
            Ok(Self(minuto))
        } else {
            Err("minuto fora do dia")
        }
    }
}

impl From<Minuto> for u16 {
    fn from(m: Minuto) -> Self {
        m.0
    }
}

/// Quando o tema fica escuro. Pode virar o dia: das 19:00 às 07:00.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Noite {
    pub de: Minuto,
    pub ate: Minuto,
}

impl Default for Noite {
    fn default() -> Self {
        Self {
            de: Minuto(19 * 60),
            ate: Minuto(7 * 60),
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Estilo {
    #[default]
    Vidro,
    Console,
    Pontos,
    Estudio,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Vidro {
    #[default]
    /// O app mede e decide.
    Auto,
    Ligado,
    Simples,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Barra {
    #[default]
    /// Endereço em cima, botões embaixo.
    Dividida,
    Cima,
    Baixo,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Organizacao {
    #[default]
    /// Parecida com o Chrome.
    Classica,
    /// Parecida com o DuckDuckGo.
    Enxuta,
}

/// A cor de destaque: `padrao`, a do estilo, ou `#rrggbb` com letras minúsculas.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct Destaque(Option<String>);

impl TryFrom<String> for Destaque {
    type Error = &'static str;

    fn try_from(texto: String) -> Result<Self, Self::Error> {
        if texto == "padrao" {
            return Ok(Self(None));
        }
        let cor = texto.to_ascii_lowercase();
        match cor.strip_prefix('#') {
            Some(d) if d.len() == 6 && d.bytes().all(|b| b.is_ascii_hexdigit()) => {
                Ok(Self(Some(cor)))
            }
            _ => Err("cor desconhecida"),
        }
    }
}

impl From<Destaque> for String {
    fn from(d: Destaque) -> Self {
        d.0.unwrap_or_else(|| "padrao".into())
    }
}

/// De 0 a 100.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "u8", into = "u8")]
pub struct Volume(u8);

impl TryFrom<u8> for Volume {
    type Error = &'static str;

    fn try_from(volume: u8) -> Result<Self, Self::Error> {
        if volume <= 100 {
            Ok(Self(volume))
        } else {
            Err("volume acima de 100")
        }
    }
}

impl From<Volume> for u8 {
    fn from(v: Volume) -> Self {
        v.0
    }
}

/// Quais efeitos tocam quando a função `efeitos_sonoros` está ligada.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sons {
    pub volume: Volume,
    pub abas: bool,
    pub menus: bool,
    pub botoes: bool,
    pub chaves: bool,
    pub tema: bool,
}

impl Default for Sons {
    fn default() -> Self {
        Self {
            volume: Volume(60),
            abas: true,
            menus: true,
            botoes: true,
            chaves: true,
            tema: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub idioma: Idioma,
    pub busca: Busca,
    pub animacoes: Animacoes,
    pub modo: Modo,
    pub tema: Tema,
    pub noite: Noite,
    pub estilo: Estilo,
    pub vidro: Vidro,
    pub destaque: Destaque,
    pub barra: Barra,
    pub organizacao: Organizacao,
    pub sons: Sons,
    pub primeira_vez: bool,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            idioma: Idioma::default(),
            busca: Busca::default(),
            animacoes: Animacoes::default(),
            modo: Modo::default(),
            tema: Tema::default(),
            noite: Noite::default(),
            estilo: Estilo::default(),
            vidro: Vidro::default(),
            destaque: Destaque::default(),
            barra: Barra::default(),
            organizacao: Organizacao::default(),
            sons: Sons::default(),
            primeira_vez: true,
        }
    }
}

/// Só o que a pessoa mudou. O resto fica como estava.
#[derive(Debug, Default)]
pub struct Mudanca {
    pub idioma: Option<Idioma>,
    pub busca: Option<Busca>,
    pub animacoes: Option<Animacoes>,
    pub modo: Option<Modo>,
    pub tema: Option<Tema>,
    pub noite: Option<Noite>,
    pub estilo: Option<Estilo>,
    pub vidro: Option<Vidro>,
    pub destaque: Option<Destaque>,
    pub barra: Option<Barra>,
    pub organizacao: Option<Organizacao>,
    pub sons: Option<Sons>,
    pub primeira_vez: Option<bool>,
}
