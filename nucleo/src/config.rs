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

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub idioma: Idioma,
    pub busca: Busca,
    pub animacoes: Animacoes,
    pub modo: Modo,
    pub primeira_vez: bool,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            idioma: Idioma::default(),
            busca: Busca::default(),
            animacoes: Animacoes::default(),
            modo: Modo::default(),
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
    pub primeira_vez: Option<bool>,
}
