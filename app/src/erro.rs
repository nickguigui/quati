use serde::{Serialize, Serializer};

/// A interface recebe só o código. O detalhe técnico vai para o registro do programa.
#[derive(Debug)]
pub enum Erro {
    Nucleo(quati_nucleo::Erro),
    Paginas(tauri_plugin_paginas::Erro),
}

pub type Resultado<T> = Result<T, Erro>;

impl From<quati_nucleo::Erro> for Erro {
    fn from(e: quati_nucleo::Erro) -> Self {
        Self::Nucleo(e)
    }
}

impl From<tauri_plugin_paginas::Erro> for Erro {
    fn from(e: tauri_plugin_paginas::Erro) -> Self {
        Self::Paginas(e)
    }
}

impl From<tauri::Error> for Erro {
    fn from(e: tauri::Error) -> Self {
        Self::Nucleo(quati_nucleo::Erro::Interno(e.to_string()))
    }
}

impl Erro {
    fn codigo(&self) -> String {
        match self {
            Self::Nucleo(e) => e.to_string(),
            // O plugin acrescenta o detalhe depois do código: "falha_interna: ...".
            Self::Paginas(e) => {
                let texto = e.to_string();
                texto.split(':').next().unwrap_or_default().to_owned()
            }
        }
    }
}

impl Serialize for Erro {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let codigo = self.codigo();
        if matches!(codigo.as_str(), "falha_interna" | "banco_indisponivel") {
            eprintln!("{self:?}");
        }
        s.serialize_str(&codigo)
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn so_o_codigo_sai() {
        let detalhe = "não abriu /data/data/app".to_owned();
        for (erro, codigo) in [
            (
                quati_nucleo::Erro::FuncaoDesligada.into(),
                "funcao_desligada",
            ),
            (
                quati_nucleo::Erro::Interno(detalhe.clone()).into(),
                "falha_interna",
            ),
            (
                tauri_plugin_paginas::Erro::Interno(detalhe).into(),
                "falha_interna",
            ),
            (
                tauri_plugin_paginas::Erro::MotorAntigo.into(),
                "motor_antigo",
            ),
        ] {
            let erro: Erro = erro;
            assert_eq!(serde_json::to_value(erro).unwrap(), codigo);
        }
    }
}
