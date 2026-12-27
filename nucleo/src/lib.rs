//! Regras do Qoto que rodam sem celular nem janela.

pub mod banco;
pub mod config;
pub mod destino;
mod erro;
pub mod funcoes;
pub mod html;
mod pacote;
pub mod sons;
mod texto;

pub use erro::{Erro, Resultado};
