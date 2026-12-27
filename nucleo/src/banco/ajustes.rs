use super::Banco;
use crate::{
    Erro, Resultado,
    config::{Config, Mudanca},
    funcoes::Escolhas,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Serialize, de::DeserializeOwned};

impl Banco {
    pub fn config(&self) -> Resultado<Config> {
        let c = &self.con;
        let padrao = Config::default();
        Ok(Config {
            idioma: ler(c, "idioma")?.unwrap_or(padrao.idioma),
            busca: ler(c, "busca")?.unwrap_or(padrao.busca),
            animacoes: ler(c, "animacoes")?.unwrap_or(padrao.animacoes),
            modo: ler(c, "modo")?.unwrap_or(padrao.modo),
            tema: ler(c, "tema")?.unwrap_or(padrao.tema),
            noite: ler(c, "noite")?.unwrap_or(padrao.noite),
            estilo: ler(c, "estilo")?.unwrap_or(padrao.estilo),
            vidro: ler(c, "vidro")?.unwrap_or(padrao.vidro),
            destaque: ler(c, "destaque")?.unwrap_or(padrao.destaque),
            barra: ler(c, "barra")?.unwrap_or(padrao.barra),
            organizacao: ler(c, "organizacao")?.unwrap_or(padrao.organizacao),
            sons: ler(c, "sons")?.unwrap_or(padrao.sons),
            primeira_vez: ler(c, "primeiraVez")?.unwrap_or(padrao.primeira_vez),
        })
    }

    pub fn config_mudar(&mut self, m: Mudanca) -> Resultado<Config> {
        let tx = self.con.transaction()?;
        gravar(&tx, "idioma", m.idioma)?;
        gravar(&tx, "busca", m.busca)?;
        gravar(&tx, "animacoes", m.animacoes)?;
        gravar(&tx, "modo", m.modo)?;
        gravar(&tx, "tema", m.tema)?;
        gravar(&tx, "noite", m.noite)?;
        gravar(&tx, "estilo", m.estilo)?;
        gravar(&tx, "vidro", m.vidro)?;
        gravar(&tx, "destaque", m.destaque)?;
        gravar(&tx, "barra", m.barra)?;
        gravar(&tx, "organizacao", m.organizacao)?;
        gravar(&tx, "sons", m.sons)?;
        gravar(&tx, "primeiraVez", m.primeira_vez)?;
        tx.commit()?;
        self.config()
    }

    pub fn escolhas(&self) -> Resultado<Escolhas> {
        let mut busca = self.con.prepare_cached("SELECT id, ligada FROM funcoes")?;
        let linhas = busca.query_map([], |l| Ok((l.get(0)?, l.get(1)?)))?;
        Ok(Escolhas(linhas.collect::<Result<_, _>>()?))
    }

    /// Vazio volta ao padrão.
    pub fn escolhas_guardar(&mut self, escolhas: &Escolhas) -> Resultado<()> {
        let tx = self.con.transaction()?;
        tx.execute("DELETE FROM funcoes", [])?;
        for (id, ligada) in &escolhas.0 {
            tx.execute(
                "INSERT INTO funcoes (id, ligada) VALUES (?1, ?2)",
                params![id, ligada],
            )?;
        }
        tx.commit()?;
        Ok(())
    }
}

/// Valor que esta versão não entende vale como o padrão, em vez de travar o app.
fn ler<T: DeserializeOwned>(con: &Connection, chave: &str) -> Resultado<Option<T>> {
    let valor: Option<String> = con
        .prepare_cached("SELECT valor FROM configuracoes WHERE chave = ?1")?
        .query_row([chave], |l| l.get(0))
        .optional()?;
    Ok(valor.and_then(|v| serde_json::from_str(&v).ok()))
}

fn gravar<T: Serialize>(con: &Connection, chave: &str, valor: Option<T>) -> Resultado<()> {
    let Some(valor) = valor else { return Ok(()) };
    let valor = serde_json::to_string(&valor).map_err(|e| Erro::Interno(e.to_string()))?;
    con.execute(
        "INSERT INTO configuracoes (chave, valor) VALUES (?1, ?2)
            ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor",
        [chave, &valor],
    )?;
    Ok(())
}

#[cfg(test)]
mod testes {
    use super::super::testes::novo;
    use super::*;
    use crate::{
        config::{Busca, Destaque, Estilo, Idioma, Minuto, Modo, Noite, Tema, Volume},
        funcoes::Pacote,
    };

    #[test]
    fn muda_so_o_que_foi_pedido() {
        let (mut b, _pasta) = novo();
        assert_eq!(b.config().unwrap(), Config::default());
        let c = b
            .config_mudar(Mudanca {
                busca: Some(Busca::Google),
                primeira_vez: Some(false),
                ..Default::default()
            })
            .unwrap();
        assert_eq!((c.busca, c.primeira_vez), (Busca::Google, false));
        let c = b
            .config_mudar(Mudanca {
                modo: Some(Modo::Player),
                ..Default::default()
            })
            .unwrap();
        assert_eq!((c.busca, c.modo), (Busca::Google, Modo::Player));
    }

    #[test]
    fn tema_e_horario_vao_e_voltam() {
        let (mut b, _pasta) = novo();
        let minuto = |m: u16| Minuto::try_from(m).unwrap();
        let noite = Noite {
            de: minuto(0),
            ate: minuto(1439),
        };
        let c = b
            .config_mudar(Mudanca {
                tema: Some(Tema::Horario),
                noite: Some(noite),
                ..Default::default()
            })
            .unwrap();
        assert_eq!((c.tema, c.noite), (Tema::Horario, noite));
        assert_eq!(b.config().unwrap(), c);
        assert!(Minuto::try_from(1440).is_err());
    }

    #[test]
    fn visual_vai_e_volta() {
        let (mut b, _pasta) = novo();
        let destaque = Destaque::try_from("#BEF23C".to_string()).unwrap();
        let c = b
            .config_mudar(Mudanca {
                estilo: Some(Estilo::Console),
                destaque: Some(destaque.clone()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!((c.estilo, &c.destaque), (Estilo::Console, &destaque));
        assert_eq!(String::from(destaque), "#bef23c");
        assert_eq!(b.config().unwrap(), c);
        for ruim in ["", "#fff", "#12345g", "red", "#1234567", "url(x)"] {
            assert!(Destaque::try_from(ruim.to_string()).is_err(), "{ruim}");
        }
        assert!(Volume::try_from(101).is_err());
    }

    #[test]
    fn valor_desconhecido_vira_o_padrao() {
        let (b, _pasta) = novo();
        b.con
            .execute_batch(
                "INSERT INTO configuracoes VALUES ('idioma', '\"klingon\"'), ('modo', '{'),
                    ('tema', '\"roxo\"'), ('noite', '{\"de\":1440,\"ate\":0}')",
            )
            .unwrap();
        let c = b.config().unwrap();
        assert_eq!((c.idioma, c.modo), (Idioma::Sistema, Modo::Navegador));
        assert_eq!((c.tema, c.noite), (Tema::Sistema, Noite::default()));
    }

    #[test]
    fn escolhas_vao_e_voltam() {
        let (mut b, _pasta) = novo();
        assert_eq!(b.escolhas().unwrap(), Escolhas::default());
        let mut e = Escolhas::do_pacote(Pacote::Completo);
        e.mudar("historico", false).unwrap();
        b.escolhas_guardar(&e).unwrap();
        assert_eq!(b.escolhas().unwrap(), e);
        b.escolhas_guardar(&Escolhas::default()).unwrap();
        assert!(b.escolhas().unwrap().ligada("historico"));
    }
}
