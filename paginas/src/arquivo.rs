//! O que só o Rust do app usa. A interface não tem comando para isto, porque leva caminho.

use crate::{Erro, Paginas, Resultado};
use serde::Deserialize;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use tauri::Runtime;

/// Cópia do arquivo escolhido, em uma pasta do app. Quem recebe apaga depois de usar.
#[derive(Debug, Deserialize)]
pub struct Arquivo {
    pub caminho: PathBuf,
    /// Nome original. Vem de fora: serve para mostrar, nunca para montar caminho.
    pub nome: String,
}

impl<R: Runtime> Paginas<R> {
    /// Abre o seletor do sistema. `None` se a pessoa desistir.
    pub async fn escolher_arquivo(&self) -> Resultado<Option<Arquivo>> {
        ler(self.executar("escolherArquivo", json!({})).await?)
    }

    /// O mesmo, para um MP3. O conteúdo ainda não foi conferido.
    pub async fn escolher_som(&self) -> Resultado<Option<Arquivo>> {
        ler(self
            .executar("escolherArquivo", json!({ "som": true }))
            .await?)
    }

    /// O arquivo que chegou pelo "Abrir com". Devolve uma vez só.
    pub async fn arquivo_recebido(&self) -> Resultado<Option<Arquivo>> {
        ler(self.executar("arquivoRecebido", json!({})).await?)
    }

    /// Abre uma aba que lê só `pasta`, em uma origem que é só dela.
    pub async fn abrir_local(&self, id: &str, pasta: &Path, inicio: &str) -> Resultado<Value> {
        if !id_valido(id) {
            return Err(Erro::EnderecoRecusado);
        }
        let dados = json!({ "id": id, "pasta": pasta, "inicio": inicio });
        self.executar("abrirLocal", dados).await
    }
}

/// O `id` vira parte do endereço, então só aceita o formato exato.
fn id_valido(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Sem arquivo, o sistema responde `{}`.
fn ler(dados: Value) -> Resultado<Option<Arquivo>> {
    if dados.get("caminho").is_none() {
        return Ok(None);
    }
    serde_json::from_value(dados)
        .map(Some)
        .map_err(|e| Erro::Interno(e.to_string()))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn id_so_aceita_o_formato_exato() {
        assert!(id_valido("0123456789abcdef0123456789abcdef"));
        for ruim in [
            "",
            "0123456789ABCDEF0123456789ABCDEF",
            "0123456789abcdef0123456789abcde",
            "0123456789abcdef0123456789abcde.",
            "../../../../../../../../../../ab",
        ] {
            assert!(!id_valido(ruim), "{ruim}");
        }
    }

    #[test]
    fn sem_arquivo_vira_nada() {
        assert!(ler(json!({})).unwrap().is_none());
        let a = ler(json!({ "caminho": "/x/y", "nome": "a.html" }));
        assert_eq!(a.unwrap().unwrap().nome, "a.html");
    }
}
