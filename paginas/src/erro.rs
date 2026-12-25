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
    /// Sites e interface dividiriam o processo, e o app pediu para não aceitar isso.
    #[error("motor_antigo")]
    MotorAntigo,
    #[error("falha_interna: {0}")]
    Interno(String),
}

impl Erro {
    /// O Kotlin só devolve texto. Os códigos conhecidos voltam a ser o erro certo.
    #[cfg_attr(not(target_os = "android"), allow(dead_code))]
    pub(crate) fn do_codigo(texto: &str) -> Self {
        [
            Self::EnderecoRecusado,
            Self::SemSuporte,
            Self::AbaInexistente,
            Self::MotorAntigo,
        ]
        .into_iter()
        .find(|e| texto.contains(&e.to_string()))
        .unwrap_or_else(|| Self::Interno(texto.to_owned()))
    }
}

pub type Resultado<T> = Result<T, Erro>;

impl Serialize for Erro {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
