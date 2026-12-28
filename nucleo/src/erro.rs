use rusqlite::ErrorCode;
use std::io;

/// A interface recebe só o código. O texto traduzido fica nela, e o detalhe técnico, no `Debug`.
#[derive(Debug, thiserror::Error)]
pub enum Erro {
    #[error("endereco_recusado")]
    EnderecoRecusado,
    #[error("funcao_desligada")]
    FuncaoDesligada,
    /// Ainda não existe nesta fase.
    #[error("funcao_indisponivel")]
    FuncaoIndisponivel,
    #[error("nao_encontrado")]
    NaoEncontrado,
    /// Outro favorito já tem este endereço.
    #[error("favorito_repetido")]
    FavoritoRepetido,
    /// O arquivo do banco não serve mais. `Banco::abrir` resolve começando outro.
    #[error("banco_indisponivel")]
    BancoEstragado(rusqlite::Error),
    #[error("banco_indisponivel")]
    Banco(rusqlite::Error),
    #[error("sem_espaco")]
    SemEspaco,
    /// Não é .html, .htm nem .zip. No lugar de um som, não é um MP3.
    #[error("arquivo_recusado")]
    ArquivoRecusado,
    #[error("arquivo_grande")]
    ArquivoGrande,
    #[error("zip_invalido")]
    ZipInvalido,
    /// Nome ou tipo de arquivo que poderia sair da pasta ou enganar o sistema.
    #[error("zip_perigoso")]
    ZipPerigoso,
    #[error("zip_grande")]
    ZipGrande,
    #[error("zip_com_senha")]
    ZipComSenha,
    #[error("zip_sem_html")]
    ZipSemHtml,
    #[error("falha_interna")]
    Interno(String),
}

pub type Resultado<T> = Result<T, Erro>;

/// O `sqlite_error_code` do rusqlite esquece o erro que aparece ao ler o SQL.
pub(crate) fn codigo(e: &rusqlite::Error) -> Option<ErrorCode> {
    match e {
        rusqlite::Error::SqlInputError { error, .. } => Some(error.code),
        _ => e.sqlite_error_code(),
    }
}

impl From<rusqlite::Error> for Erro {
    fn from(e: rusqlite::Error) -> Self {
        match codigo(&e) {
            Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase) => Self::BancoEstragado(e),
            Some(ErrorCode::DiskFull) => Self::SemEspaco,
            _ => Self::Banco(e),
        }
    }
}

impl From<io::Error> for Erro {
    fn from(e: io::Error) -> Self {
        match e.kind() {
            io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => Self::SemEspaco,
            _ => Self::Interno(e.to_string()),
        }
    }
}
