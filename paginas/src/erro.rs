use serde::{Serialize, Serializer};

/// A interface recebe só o código. O texto traduzido fica nela.
#[derive(Debug, thiserror::Error)]
pub enum Erro {
    #[error("endereco_recusado")]
    EnderecoRecusado,
    #[error("sem_suporte")]
    SemSuporte,
    #[error("aba_inexistente")]
    AbaInexistente,
    #[error("falha_interna: {0}")]
    Interno(String),
}

pub type Resultado<T> = Result<T, Erro>;

impl Serialize for Erro {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
