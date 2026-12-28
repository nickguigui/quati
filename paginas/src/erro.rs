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
    /// O arquivo baixado não está mais lá.
    #[error("nao_encontrado")]
    NaoEncontrado,
    #[error("arquivo_grande")]
    ArquivoGrande,
    /// Não é do tipo pedido, ou não deu para ler.
    #[error("arquivo_recusado")]
    ArquivoRecusado,
    #[error("funcao_desligada")]
    FuncaoDesligada,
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
            Self::NaoEncontrado,
            Self::ArquivoGrande,
            Self::ArquivoRecusado,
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

#[cfg(test)]
mod testes {
    use super::Erro;

    #[test]
    fn codigo_vindo_do_kotlin_volta_a_ser_o_erro() {
        for codigo in [
            "motor_antigo",
            "nao_encontrado",
            "arquivo_grande",
            "arquivo_recusado",
        ] {
            assert_eq!(Erro::do_codigo(codigo).to_string(), codigo);
        }
        assert_eq!(Erro::do_codigo("x").to_string(), "falha_interna: x");
    }
}
