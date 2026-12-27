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

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub idioma: Idioma,
    pub busca: Busca,
    pub animacoes: Animacoes,
    pub modo: Modo,
    pub tema: Tema,
    pub noite: Noite,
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
    pub primeira_vez: Option<bool>,
}
