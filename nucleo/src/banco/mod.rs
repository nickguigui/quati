//! Banco SQLite. Tudo que chega vai por parâmetro e com tamanho limitado.

mod ajustes;
mod esquema;
mod navegacao;
mod recentes;

pub use navegacao::{Aba, Baixa, BaixaGuardada, Estado, Favorito, Visita};
pub use recentes::Recente;

use crate::{Erro, Resultado};
use rusqlite::Connection;
use std::{
    fs, io,
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

/// Visitas guardadas. Acima disto, saem as mais antigas ao abrir o app.
const MAX_HISTORICO: u32 = 50_000;
const MAX_BAIXAS: u32 = 1_000;
/// Começo do nome de um banco estragado, guardado ao lado do novo.
const ESTRAGADO: &str = "qoto-estragado-";

pub struct Banco {
    con: Connection,
    interrompidas: Vec<u32>,
}

impl Banco {
    /// Abre ou cria. O `bool` diz se o arquivo estava estragado: ele foi guardado ao lado, e
    /// este banco começou vazio.
    pub fn abrir(arquivo: &Path) -> Resultado<(Self, bool)> {
        if let Some(pasta) = arquivo.parent() {
            fs::create_dir_all(pasta)?;
        }
        match Self::tentar(arquivo) {
            Err(Erro::BancoEstragado(_)) => {
                guardar_estragado(arquivo)?;
                Ok((Self::tentar(arquivo)?, true))
            }
            outro => outro.map(|b| (b, false)),
        }
    }

    fn tentar(arquivo: &Path) -> Resultado<Self> {
        let mut con = Connection::open(arquivo)?;
        con.busy_timeout(Duration::from_secs(5))?;
        con.pragma_update(None, "journal_mode", "WAL")?;
        con.pragma_update(None, "synchronous", "NORMAL")?;
        // Histórico apagado some do arquivo, não só da lista.
        con.pragma_update(None, "secure_delete", "ON")?;
        esquema::conferir(&con)?;
        esquema::migrar(&mut con, esquema::MIGRACOES)?;
        esquema::conferir_tabelas(&con)?;
        let mut banco = Self {
            con,
            interrompidas: Vec::new(),
        };
        match banco.arrumar() {
            Err(e @ Erro::BancoEstragado(_)) => Err(e),
            // Com o disco cheio não dá para arrumar, mas ainda dá para ler.
            _ => Ok(banco),
        }
    }

    /// Só ao abrir: nenhum download sobrevive ao fim do app, e as listas não crescem para sempre.
    fn arrumar(&mut self) -> Resultado<()> {
        self.interrompidas = self
            .con
            .prepare("UPDATE baixas SET estado = 'falhou' WHERE estado = 'andando' RETURNING id")?
            .query_map([], |l| l.get(0))?
            .collect::<Result<_, _>>()?;
        self.con.execute(
            "DELETE FROM historico WHERE quando <=
                (SELECT quando FROM historico ORDER BY quando DESC LIMIT 1 OFFSET ?1)",
            [MAX_HISTORICO],
        )?;
        self.con.execute(
            "DELETE FROM baixas WHERE quando <=
                (SELECT quando FROM baixas ORDER BY quando DESC LIMIT 1 OFFSET ?1)",
            [MAX_BAIXAS],
        )?;
        Ok(())
    }

    /// As baixas que o app deixou no meio quando fechou. Entrega uma vez só.
    pub fn baixas_interrompidas(&mut self) -> Vec<u32> {
        std::mem::take(&mut self.interrompidas)
    }

    /// O banco guardado ao lado ainda tem o histórico antigo.
    fn apagar_estragados(&self) -> Resultado<()> {
        let Some(pasta) = self.con.path().and_then(|p| Path::new(p).parent()) else {
            return Ok(());
        };
        for item in fs::read_dir(pasta)? {
            let item = item?;
            if item.file_name().to_string_lossy().starts_with(ESTRAGADO) {
                fs::remove_file(item.path())?;
            }
        }
        Ok(())
    }
}

/// O diário (`-wal`) precisa ir junto: ao lado de um banco novo, ele estragaria o novo.
fn guardar_estragado(arquivo: &Path) -> Resultado<()> {
    let destino = arquivo.with_file_name(format!("{ESTRAGADO}{}.db", agora()));
    for final_ in ["", "-wal", "-shm"] {
        match fs::rename(com_final(arquivo, final_), com_final(&destino, final_)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.into()),
            _ => {}
        }
    }
    Ok(())
}

fn com_final(arquivo: &Path, final_: &str) -> PathBuf {
    let mut nome = arquivo.as_os_str().to_owned();
    nome.push(final_);
    nome.into()
}

/// Milissegundos desde 1970, como o `Date.now()` da interface.
fn agora() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

#[cfg(test)]
pub(crate) mod testes {
    use super::*;
    use crate::config::{Idioma, Mudanca};
    use tempfile::TempDir;

    pub fn novo() -> (Banco, TempDir) {
        let pasta = tempfile::tempdir().unwrap();
        let (banco, refeito) = Banco::abrir(&pasta.path().join("dados/qoto.db")).unwrap();
        assert!(!refeito);
        (banco, pasta)
    }

    fn guardados(pasta: &Path) -> Vec<PathBuf> {
        fs::read_dir(pasta)
            .unwrap()
            .map(|e| e.unwrap().path())
            .filter(|p| p.to_string_lossy().contains("estragado"))
            .collect()
    }

    #[test]
    fn dados_continuam_ao_reabrir() {
        let pasta = tempfile::tempdir().unwrap();
        let arquivo = pasta.path().join("qoto.db");
        let (mut b, _) = Banco::abrir(&arquivo).unwrap();
        b.config_mudar(Mudanca {
            idioma: Some(Idioma::Ru),
            ..Default::default()
        })
        .unwrap();
        b.favorito_criar("https://exemplo.com/", "Exemplo").unwrap();
        drop(b);
        let (b, refeito) = Banco::abrir(&arquivo).unwrap();
        assert!(!refeito);
        assert_eq!(b.config().unwrap().idioma, Idioma::Ru);
        assert_eq!(b.favoritos().unwrap().len(), 1);
    }

    #[test]
    fn arquivo_que_nao_e_banco_vai_para_o_lado() {
        let pasta = tempfile::tempdir().unwrap();
        let arquivo = pasta.path().join("qoto.db");
        let lixo = b"isto nunca foi um banco de dados".repeat(200);
        fs::write(&arquivo, &lixo).unwrap();
        fs::write(pasta.path().join("qoto.db-wal"), &lixo).unwrap();

        let (b, refeito) = Banco::abrir(&arquivo).unwrap();
        assert!(refeito);
        b.favorito_criar("https://exemplo.com/", "").unwrap();
        assert_eq!(fs::read(&guardados(pasta.path())[0]).unwrap(), lixo);
        let diario = fs::read(pasta.path().join("qoto.db-wal")).unwrap();
        assert!(
            !diario.starts_with(&lixo[..32]),
            "o diário velho não pode ficar"
        );

        drop(b);
        let (b, refeito) = Banco::abrir(&arquivo).unwrap();
        assert!(!refeito, "o aviso é uma vez só");
        assert_eq!(b.favoritos().unwrap().len(), 1);

        b.historico_limpar(Some(0)).unwrap();
        assert!(!guardados(pasta.path()).is_empty(), "só uma parte");
        b.historico_limpar(None).unwrap();
        assert!(guardados(pasta.path()).is_empty(), "o velho também sai");
        assert_eq!(b.favoritos().unwrap().len(), 1);
    }

    #[test]
    fn banco_com_uma_pagina_estragada_vai_para_o_lado() {
        let pasta = tempfile::tempdir().unwrap();
        let arquivo = pasta.path().join("qoto.db");
        let (b, _) = Banco::abrir(&arquivo).unwrap();
        for i in 0..200 {
            b.historico_registrar(&format!("https://exemplo.com/{i}"), "título")
                .unwrap();
        }
        drop(b);
        // Só uma página do meio. Nada do que roda ao abrir passa por ela, além da verificação.
        let mut bytes = fs::read(&arquivo).unwrap();
        let marca = b"https://exemplo.com/100";
        let onde = bytes.windows(marca.len()).position(|j| j == marca).unwrap();
        let pagina = onde / 4096 * 4096;
        bytes[pagina..pagina + 4096].fill(0xAA);
        fs::write(&arquivo, bytes).unwrap();

        let (b, refeito) = Banco::abrir(&arquivo).unwrap();
        assert!(refeito);
        assert!(b.historico(None, None, None).unwrap().is_empty());
        assert_eq!(guardados(pasta.path()).len(), 1);
    }

    #[test]
    fn banco_de_versao_futura_ou_de_outro_programa_vai_para_o_lado() {
        for sql in ["PRAGMA user_version = 999", "CREATE TABLE favoritos (x)"] {
            let pasta = tempfile::tempdir().unwrap();
            let arquivo = pasta.path().join("qoto.db");
            Connection::open(&arquivo)
                .unwrap()
                .execute_batch(sql)
                .unwrap();
            let (b, refeito) = Banco::abrir(&arquivo).unwrap();
            assert!(refeito, "{sql}");
            assert!(b.favoritos().unwrap().is_empty());
        }
    }

    #[test]
    fn falha_que_nao_e_estrago_nao_troca_o_banco() {
        // Uma pasta no lugar do arquivo: não abre, mas também não some com nada.
        let pasta = tempfile::tempdir().unwrap();
        let arquivo = pasta.path().join("qoto.db");
        fs::create_dir(&arquivo).unwrap();
        assert!(matches!(Banco::abrir(&arquivo), Err(Erro::Banco(_))));
        assert!(arquivo.is_dir());
        assert!(guardados(pasta.path()).is_empty());
    }
}
