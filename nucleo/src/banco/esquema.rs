use crate::{Erro, Resultado, erro::codigo};
use rusqlite::{Connection, ErrorCode, ffi};

/// Uma por versão, na ordem. A que já saiu em um APK nunca muda: acrescente outra.
pub const MIGRACOES: &[&str] = &["
    CREATE TABLE configuracoes (
        chave TEXT PRIMARY KEY NOT NULL,
        valor TEXT NOT NULL
    ) STRICT, WITHOUT ROWID;

    CREATE TABLE funcoes (
        id TEXT PRIMARY KEY NOT NULL,
        ligada INTEGER NOT NULL
    ) STRICT, WITHOUT ROWID;

    CREATE TABLE favoritos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL UNIQUE,
        titulo TEXT NOT NULL,
        criado INTEGER NOT NULL
    ) STRICT;

    -- `procura` é título e endereço em minúsculas e sem acento.
    CREATE TABLE historico (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL,
        titulo TEXT NOT NULL,
        procura TEXT NOT NULL,
        quando INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX historico_quando ON historico (quando);

    -- O id vem do plugin e não se repete entre uma abertura do app e outra.
    CREATE TABLE baixas (
        id INTEGER PRIMARY KEY,
        nome TEXT NOT NULL,
        url TEXT NOT NULL,
        recebido INTEGER NOT NULL,
        total INTEGER NOT NULL,
        estado TEXT NOT NULL,
        quando INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX baixas_quando ON baixas (quando);

    CREATE TABLE abas (
        posicao INTEGER PRIMARY KEY,
        url TEXT NOT NULL,
        titulo TEXT NOT NULL,
        ativa INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE recentes (
        id TEXT PRIMARY KEY NOT NULL,
        nome TEXT NOT NULL,
        inicio TEXT NOT NULL,
        aberto INTEGER NOT NULL
    ) STRICT, WITHOUT ROWID;
"];

/// Procura páginas trocadas. Sem isto, o estrago só apareceria no meio do uso.
pub fn conferir(con: &Connection) -> Resultado<()> {
    let resposta: String = con.query_row("PRAGMA quick_check(1)", [], |l| l.get(0))?;
    if resposta != "ok" {
        return Err(estragado(resposta));
    }
    Ok(())
}

pub fn migrar(con: &mut Connection, migracoes: &[&str]) -> Resultado<()> {
    let versao: i64 = con.query_row("PRAGMA user_version", [], |l| l.get(0))?;
    let feitas = usize::try_from(versao).unwrap_or(usize::MAX);
    let Some(faltam) = migracoes.get(feitas..) else {
        return Err(estragado(format!("versão {versao} não é deste app")));
    };
    for (i, sql) in faltam.iter().enumerate() {
        // A versão muda junto com as tabelas, ou nada muda.
        let tx = con.transaction()?;
        tx.execute_batch(sql).map_err(incompativel)?;
        tx.pragma_update(None, "user_version", versao + i as i64 + 1)?;
        tx.commit()?;
    }
    Ok(())
}

/// Um banco com a versão certa e sem as tabelas não serve.
pub fn conferir_tabelas(con: &Connection) -> Resultado<()> {
    con.prepare(
        "SELECT 1 FROM configuracoes, funcoes, favoritos, historico, baixas, abas, recentes",
    )
    .map_err(incompativel)?;
    Ok(())
}

/// "Tabela já existe" ou "não existe": o arquivo é um banco, mas não é o nosso.
fn incompativel(e: rusqlite::Error) -> Erro {
    match codigo(&e) {
        Some(ErrorCode::Unknown) => Erro::BancoEstragado(e),
        _ => e.into(),
    }
}

fn estragado(motivo: String) -> Erro {
    Erro::BancoEstragado(rusqlite::Error::SqliteFailure(
        ffi::Error::new(ffi::SQLITE_CORRUPT),
        Some(motivo),
    ))
}

#[cfg(test)]
mod testes {
    use super::*;

    fn versao(con: &Connection) -> i64 {
        con.query_row("PRAGMA user_version", [], |l| l.get(0))
            .unwrap()
    }

    #[test]
    fn migra_so_o_que_falta_e_guarda_os_dados() {
        let mut con = Connection::open_in_memory().unwrap();
        let um = "CREATE TABLE t (a TEXT); INSERT INTO t VALUES ('x');";
        let dois = "ALTER TABLE t ADD COLUMN b TEXT NOT NULL DEFAULT 'y';";
        migrar(&mut con, &[um]).unwrap();
        assert_eq!(versao(&con), 1);
        migrar(&mut con, &[um, dois]).unwrap();
        migrar(&mut con, &[um, dois]).unwrap();
        assert_eq!(versao(&con), 2);
        let linha: (String, String) = con
            .query_row("SELECT a, b FROM t", [], |l| Ok((l.get(0)?, l.get(1)?)))
            .unwrap();
        assert_eq!(linha, ("x".into(), "y".into()));
    }

    #[test]
    fn migracao_que_falha_nao_deixa_metade() {
        let mut con = Connection::open_in_memory().unwrap();
        let ruim = "CREATE TABLE nova (a); INSERT INTO nao_existe VALUES (1);";
        assert!(migrar(&mut con, &["CREATE TABLE t (a)", ruim]).is_err());
        assert_eq!(versao(&con), 1);
        assert!(con.prepare("SELECT * FROM nova").is_err());
    }
}
