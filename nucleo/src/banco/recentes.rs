use super::{Banco, agora};
use crate::{
    Erro, Resultado,
    html::Importado,
    texto::{MAX_TITULO, limpar},
};
use rusqlite::{OptionalExtension, Row, params};
use serde::Serialize;

/// Arquivo HTML que a pessoa abriu.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Recente {
    pub id: String,
    pub nome: String,
    pub aberto: i64,
    /// Só quando o comando acabou de abrir a aba.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aba: Option<u32>,
}

impl Banco {
    pub fn recentes(&self) -> Resultado<Vec<Recente>> {
        let mut busca = self
            .con
            .prepare_cached("SELECT id, nome, aberto FROM recentes ORDER BY aberto DESC, id")?;
        let linhas = busca.query_map([], recente)?;
        Ok(linhas.collect::<Result<_, _>>()?)
    }

    pub fn recente_guardar(&self, importado: &Importado, nome: &str) -> Resultado<Recente> {
        Ok(self.con.query_row(
            "INSERT INTO recentes (id, nome, inicio, aberto) VALUES (?1, ?2, ?3, ?4)
                RETURNING id, nome, aberto",
            params![
                importado.id,
                limpar(nome, MAX_TITULO),
                importado.inicio,
                agora()
            ],
            recente,
        )?)
    }

    /// Marca como aberto agora e devolve a página inicial.
    pub fn recente_usar(&self, id: &str) -> Resultado<String> {
        self.con
            .query_row(
                "UPDATE recentes SET aberto = ?2 WHERE id = ?1 RETURNING inicio",
                params![id, agora()],
                |l| l.get(0),
            )
            .optional()?
            .ok_or(Erro::NaoEncontrado)
    }

    pub fn recente_remover(&self, id: &str) -> Resultado<Vec<Recente>> {
        self.con
            .execute("DELETE FROM recentes WHERE id = ?1", [id])?;
        self.recentes()
    }
}

fn recente(l: &Row) -> rusqlite::Result<Recente> {
    Ok(Recente {
        id: l.get(0)?,
        nome: l.get(1)?,
        aberto: l.get(2)?,
        aba: None,
    })
}

#[cfg(test)]
mod testes {
    use super::super::testes::novo;
    use super::*;

    #[test]
    fn guarda_usa_e_remove() {
        let (b, _pasta) = novo();
        let i = Importado {
            id: "0".repeat(32),
            inicio: "site/index.html".into(),
        };
        let r = b.recente_guardar(&i, "Meu\nsite.zip").unwrap();
        assert_eq!(r.nome, "Meu site.zip");
        assert_eq!(b.recente_usar(&i.id).unwrap(), "site/index.html");
        assert_eq!(b.recentes().unwrap().len(), 1);
        assert!(b.recente_remover(&i.id).unwrap().is_empty());
        assert!(matches!(b.recente_usar(&i.id), Err(Erro::NaoEncontrado)));
    }
}
