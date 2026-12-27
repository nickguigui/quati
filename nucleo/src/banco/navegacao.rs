use super::{Banco, agora};
use crate::{
    Erro, Resultado,
    destino::guardavel,
    texto::{MAX_TITULO, dobrar, limpar},
};
use rusqlite::{Connection, ErrorCode, OptionalExtension, Row, ToSql, params};
use serde::{Deserialize, Serialize};

const MAX_ABAS: usize = 500;
/// Palavras da busca que contam. O resto não muda o resultado de ninguém.
const MAX_PALAVRAS: usize = 8;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Favorito {
    pub id: i64,
    pub url: String,
    pub titulo: String,
    pub criado: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Visita {
    pub id: i64,
    pub url: String,
    pub titulo: String,
    pub quando: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Estado {
    Andando,
    Pronta,
    Falhou,
    Cancelada,
}

impl Estado {
    fn texto(self) -> &'static str {
        match self {
            Self::Andando => "andando",
            Self::Pronta => "pronta",
            Self::Falhou => "falhou",
            Self::Cancelada => "cancelada",
        }
    }
}

/// O que chega do evento `baixa`.
#[derive(Debug, Clone)]
pub struct Baixa {
    pub id: u32,
    pub nome: String,
    pub url: String,
    pub recebido: i64,
    /// -1 se o site não disse.
    pub total: i64,
    pub estado: Estado,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BaixaGuardada {
    pub id: u32,
    pub nome: String,
    pub url: String,
    pub recebido: i64,
    pub total: i64,
    pub estado: String,
    pub quando: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Aba {
    pub url: String,
    #[serde(default)]
    pub titulo: String,
    #[serde(default)]
    pub ativa: bool,
    /// Só para descartar: aba anônima nunca chega ao banco.
    #[serde(default, skip_serializing)]
    pub anonima: bool,
}

impl Banco {
    pub fn favoritos(&self) -> Resultado<Vec<Favorito>> {
        let mut busca = self
            .con
            .prepare_cached("SELECT id, url, titulo, criado FROM favoritos ORDER BY id")?;
        let linhas = busca.query_map([], favorito)?;
        Ok(linhas.collect::<Result<_, _>>()?)
    }

    /// Endereço que já é favorito não se repete: só ganha o título novo.
    pub fn favorito_criar(&self, url: &str, titulo: &str) -> Resultado<Favorito> {
        Ok(self.con.query_row(
            "INSERT INTO favoritos (url, titulo, criado) VALUES (?1, ?2, ?3)
                ON CONFLICT (url) DO UPDATE SET titulo = excluded.titulo
                RETURNING id, url, titulo, criado",
            params![guardavel(url)?, limpar(titulo, MAX_TITULO), agora()],
            favorito,
        )?)
    }

    pub fn favorito_mudar(
        &self,
        id: i64,
        url: Option<&str>,
        titulo: Option<&str>,
    ) -> Resultado<Favorito> {
        let url = url.map(guardavel).transpose()?;
        let titulo = titulo.map(|t| limpar(t, MAX_TITULO));
        let mudado = self
            .con
            .query_row(
                "UPDATE favoritos SET url = coalesce(?2, url), titulo = coalesce(?3, titulo)
                    WHERE id = ?1 RETURNING id, url, titulo, criado",
                params![id, url, titulo],
                favorito,
            )
            .optional();
        match mudado {
            Err(e) if e.sqlite_error_code() == Some(ErrorCode::ConstraintViolation) => {
                Err(Erro::FavoritoRepetido)
            }
            outro => outro?.ok_or(Erro::NaoEncontrado),
        }
    }

    pub fn favorito_remover(&self, id: i64) -> Resultado<Vec<Favorito>> {
        self.con
            .execute("DELETE FROM favoritos WHERE id = ?1", [id])?;
        self.favoritos()
    }

    /// Recarregar, ou o título chegar depois do endereço, não vira outra visita.
    pub fn historico_registrar(&self, url: &str, titulo: &str) -> Resultado<()> {
        let url = guardavel(url)?;
        let titulo = limpar(titulo, MAX_TITULO);
        let procura = format!("{} {}", dobrar(&titulo), dobrar(&url));
        let quando = instante_livre(&self.con, agora())?;
        let ultima: Option<(i64, String)> = self
            .con
            .prepare_cached("SELECT id, url FROM historico ORDER BY quando DESC LIMIT 1")?
            .query_row([], |l| Ok((l.get(0)?, l.get(1)?)))
            .optional()?;
        match ultima {
            Some((id, anterior)) if anterior == url => self.con.execute(
                // Ao recarregar, a página pode ainda não ter título. O antigo é melhor que nada.
                "UPDATE historico SET quando = ?2,
                    titulo = CASE ?3 WHEN '' THEN titulo ELSE ?3 END,
                    procura = CASE ?3 WHEN '' THEN procura ELSE ?4 END
                    WHERE id = ?1",
                params![id, quando, titulo, procura],
            )?,
            _ => self.con.execute(
                "INSERT INTO historico (url, titulo, procura, quando) VALUES (?1, ?2, ?3, ?4)",
                params![url, titulo, procura, quando],
            )?,
        };
        Ok(())
    }

    /// Da mais nova para a mais antiga. Todas as palavras da busca precisam aparecer.
    pub fn historico(
        &self,
        busca: Option<&str>,
        antes_de: Option<i64>,
        limite: Option<u32>,
    ) -> Resultado<Vec<Visita>> {
        let antes_de = antes_de.unwrap_or(i64::MAX);
        let limite = limite.unwrap_or(100).clamp(1, 500);
        let palavras: Vec<String> = dobrar(busca.unwrap_or_default())
            .split_whitespace()
            .take(MAX_PALAVRAS)
            .map(|p| limpar(p, MAX_TITULO))
            .collect();
        // `instr` compara letra por letra: "%" e "_" não têm significado especial.
        let sql = format!(
            "SELECT id, url, titulo, quando FROM historico WHERE quando < ?{}
                ORDER BY quando DESC LIMIT ?",
            " AND instr(procura, ?) > 0".repeat(palavras.len())
        );
        let mut dados: Vec<&dyn ToSql> = vec![&antes_de];
        dados.extend(palavras.iter().map(|p| p as &dyn ToSql));
        dados.push(&limite);
        let mut busca = self.con.prepare_cached(&sql)?;
        let linhas = busca.query_map(&dados[..], |l| {
            Ok(Visita {
                id: l.get(0)?,
                url: l.get(1)?,
                titulo: l.get(2)?,
                quando: l.get(3)?,
            })
        })?;
        Ok(linhas.collect::<Result<_, _>>()?)
    }

    pub fn historico_remover(&self, id: i64) -> Resultado<()> {
        self.con
            .execute("DELETE FROM historico WHERE id = ?1", [id])?;
        self.esvaziar_diario()
    }

    /// Sem `desde`, apaga tudo, inclusive o que ficou em um banco estragado.
    pub fn historico_limpar(&self, desde: Option<i64>) -> Resultado<()> {
        self.con.execute(
            "DELETE FROM historico WHERE quando >= ?1",
            [desde.unwrap_or(i64::MIN)],
        )?;
        if desde.is_none() {
            self.apagar_estragados()?;
        }
        self.esvaziar_diario()
    }

    /// O diário do SQLite ainda guarda as páginas antigas. Apagar precisa apagar mesmo.
    fn esvaziar_diario(&self) -> Resultado<()> {
        self.con
            .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
        Ok(())
    }

    /// Os eventos podem chegar fora de ordem: "andando" atrasado não desfaz o fim.
    pub fn baixa_registrar(&self, b: &Baixa) -> Resultado<()> {
        // `blob:`, `data:` e página local não abrem de novo, e podem ter megabytes.
        let url = guardavel(&b.url).unwrap_or_default();
        self.con.execute(
            "INSERT INTO baixas (id, nome, url, recebido, total, estado, quando)
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                ON CONFLICT (id) DO UPDATE SET nome = excluded.nome, url = excluded.url,
                    recebido = excluded.recebido, total = excluded.total, estado = excluded.estado
                    WHERE excluded.estado <> 'andando' OR baixas.estado = 'andando'",
            params![
                b.id,
                limpar(&b.nome, MAX_TITULO),
                url,
                b.recebido.max(0),
                b.total.max(-1),
                b.estado.texto(),
                agora()
            ],
        )?;
        Ok(())
    }

    pub fn baixas(&self) -> Resultado<Vec<BaixaGuardada>> {
        let mut busca = self.con.prepare_cached(
            "SELECT id, nome, url, recebido, total, estado, quando FROM baixas
                ORDER BY quando DESC, id DESC",
        )?;
        let linhas = busca.query_map([], |l| {
            Ok(BaixaGuardada {
                id: l.get(0)?,
                nome: l.get(1)?,
                url: l.get(2)?,
                recebido: l.get(3)?,
                total: l.get(4)?,
                estado: l.get(5)?,
                quando: l.get(6)?,
            })
        })?;
        Ok(linhas.collect::<Result<_, _>>()?)
    }

    /// Tira da lista. O arquivo baixado continua onde está.
    pub fn baixa_esquecer(&self, id: u32) -> Resultado<()> {
        self.con.execute("DELETE FROM baixas WHERE id = ?1", [id])?;
        self.esvaziar_diario()
    }

    /// Troca a lista inteira. Anônima, HTML local e endereço que não reabre ficam de fora.
    pub fn abas_guardar(&mut self, abas: &[Aba]) -> Resultado<Vec<Aba>> {
        let tx = self.con.transaction()?;
        tx.execute("DELETE FROM abas", [])?;
        let mut tem_ativa = false;
        let boas = abas
            .iter()
            .filter(|a| !a.anonima)
            .filter_map(|a| Some((guardavel(&a.url).ok()?, a)))
            .take(MAX_ABAS);
        for (posicao, (url, aba)) in boas.enumerate() {
            let ativa = aba.ativa && !tem_ativa;
            tem_ativa |= ativa;
            tx.execute(
                "INSERT INTO abas (posicao, url, titulo, ativa) VALUES (?1, ?2, ?3, ?4)",
                params![posicao as i64, url, limpar(&aba.titulo, MAX_TITULO), ativa],
            )?;
        }
        tx.commit()?;
        self.abas()
    }

    pub fn abas(&self) -> Resultado<Vec<Aba>> {
        let mut busca = self
            .con
            .prepare_cached("SELECT url, titulo, ativa FROM abas ORDER BY posicao")?;
        let linhas = busca.query_map([], |l| {
            Ok(Aba {
                url: l.get(0)?,
                titulo: l.get(1)?,
                ativa: l.get(2)?,
                anonima: false,
            })
        })?;
        Ok(linhas.collect::<Result<_, _>>()?)
    }
}

fn favorito(l: &Row) -> rusqlite::Result<Favorito> {
    Ok(Favorito {
        id: l.get(0)?,
        url: l.get(1)?,
        titulo: l.get(2)?,
        criado: l.get(3)?,
    })
}

/// Duas visitas no mesmo milissegundo fariam a próxima página da lista pular uma delas.
fn instante_livre(con: &Connection, agora: i64) -> Resultado<i64> {
    Ok(con
        .prepare_cached(
            "SELECT coalesce(max(quando) + 1, ?1) FROM historico
                WHERE quando >= ?1 AND quando < ?1 + 1000",
        )?
        .query_row([agora], |l| l.get(0))?)
}

#[cfg(test)]
mod testes {
    use super::super::{MAX_HISTORICO, testes::novo};
    use super::*;
    use std::fs;

    const LOCAL: &str = "https://0123456789abcdef0123456789abcdef.local.qoto.invalid/index.html";

    fn urls(v: &[Visita]) -> Vec<&str> {
        v.iter().map(|v| v.url.as_str()).collect()
    }

    fn baixa(id: u32, estado: Estado) -> Baixa {
        Baixa {
            id,
            nome: "foto.png".into(),
            url: "https://exemplo.com/foto.png".into(),
            recebido: 10,
            total: -1,
            estado,
        }
    }

    #[test]
    fn favorito_cria_muda_e_remove() {
        let (b, _pasta) = novo();
        let a = b.favorito_criar("https://exemplo.com", "Um").unwrap();
        assert_eq!(a.url, "https://exemplo.com/");
        let de_novo = b.favorito_criar("https://exemplo.com/", "Dois").unwrap();
        assert_eq!((de_novo.id, de_novo.titulo.as_str()), (a.id, "Dois"));

        let c = b.favorito_criar("https://outro.com/", "Outro").unwrap();
        let c = b.favorito_mudar(c.id, None, Some("Novo")).unwrap();
        assert_eq!(
            (c.url.as_str(), c.titulo.as_str()),
            ("https://outro.com/", "Novo")
        );
        let repetido = b.favorito_mudar(c.id, Some("https://exemplo.com/"), None);
        assert!(matches!(repetido, Err(Erro::FavoritoRepetido)));
        assert!(matches!(
            b.favorito_mudar(999, None, Some("x")),
            Err(Erro::NaoEncontrado)
        ));
        assert_eq!(b.favorito_remover(a.id).unwrap(), [c]);
    }

    #[test]
    fn nada_perigoso_ou_local_entra() {
        let (mut b, _pasta) = novo();
        for ruim in ["javascript:alert(1)", LOCAL, "http://tauri.localhost/", "x"] {
            assert!(b.favorito_criar(ruim, "").is_err(), "{ruim}");
            assert!(b.historico_registrar(ruim, "").is_err(), "{ruim}");
            let aba = Aba {
                url: ruim.into(),
                titulo: String::new(),
                ativa: true,
                anonima: false,
            };
            assert!(b.abas_guardar(&[aba]).unwrap().is_empty(), "{ruim}");
        }
        for url in ["data:text/html,oi", "blob:https://exemplo.com/1", LOCAL] {
            let mut x = baixa(1, Estado::Pronta);
            x.url = url.into();
            b.baixa_registrar(&x).unwrap();
            assert_eq!(b.baixas().unwrap()[0].url, "", "{url}");
        }
    }

    #[test]
    fn texto_de_site_e_so_dado() {
        let (b, _pasta) = novo();
        let titulo = "'); DROP TABLE historico; --";
        b.historico_registrar("https://exemplo.com/?a='%_\"", titulo)
            .unwrap();
        assert_eq!(
            b.historico(Some(titulo), None, None).unwrap()[0].titulo,
            titulo
        );
        // Curinga do SQL não vira curinga da busca.
        assert!(b.historico(Some("e%o"), None, None).unwrap().is_empty());

        b.historico_registrar("https://exemplo.com/2", &"x".repeat(100_000))
            .unwrap();
        let v = b.historico(None, None, None).unwrap();
        assert_eq!(v[0].titulo.len(), MAX_TITULO);
    }

    #[test]
    fn historico_junta_a_mesma_pagina_seguida() {
        let (b, _pasta) = novo();
        b.historico_registrar("https://a.com/", "").unwrap();
        b.historico_registrar("https://a.com/", "Título A").unwrap();
        b.historico_registrar("https://a.com/", "").unwrap();
        b.historico_registrar("https://b.com/", "B").unwrap();
        b.historico_registrar("https://a.com/", "Título A").unwrap();
        let v = b.historico(None, None, None).unwrap();
        assert_eq!(
            urls(&v),
            ["https://a.com/", "https://b.com/", "https://a.com/"]
        );
        assert_eq!(
            v[2].titulo, "Título A",
            "título vazio não apaga o que havia"
        );
    }

    #[test]
    fn historico_pagina_sem_pular_nem_repetir() {
        let (b, _pasta) = novo();
        for i in 0..25 {
            b.historico_registrar(&format!("https://a.com/{i}"), "")
                .unwrap();
        }
        let (mut vistas, mut antes_de) = (Vec::new(), None);
        loop {
            let pagina = b.historico(None, antes_de, Some(10)).unwrap();
            let Some(ultima) = pagina.last() else { break };
            antes_de = Some(ultima.quando);
            vistas.extend(pagina.into_iter().map(|v| v.url));
        }
        let certas: Vec<_> = (0..25)
            .rev()
            .map(|i| format!("https://a.com/{i}"))
            .collect();
        assert_eq!(vistas, certas);
    }

    #[test]
    fn historico_busca_sem_acento_e_em_russo() {
        let (b, _pasta) = novo();
        b.historico_registrar("https://a.com/pao", "Receita de PÃO caseiro")
            .unwrap();
        b.historico_registrar("https://b.com/", "НОВОСТИ дня")
            .unwrap();
        for (busca, url) in [
            ("pao receita", "https://a.com/pao"),
            ("Pão", "https://a.com/pao"),
            ("новости", "https://b.com/"),
            ("b.com", "https://b.com/"),
        ] {
            assert_eq!(
                urls(&b.historico(Some(busca), None, None).unwrap()),
                [url],
                "{busca}"
            );
        }
        assert!(
            b.historico(Some("pao новости"), None, None)
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn historico_apagado_some_do_disco() {
        let (b, pasta) = novo();
        let marca = "segredo-que-nao-pode-sobrar";
        for i in 0..50 {
            b.historico_registrar(&format!("https://a.com/{marca}/{i}"), marca)
                .unwrap();
        }
        let no_disco = || {
            fs::read_dir(pasta.path().join("dados")).unwrap().any(|e| {
                let bytes = fs::read(e.unwrap().path()).unwrap();
                bytes.windows(marca.len()).any(|j| j == marca.as_bytes())
            })
        };
        assert!(no_disco(), "o teste precisa achar a marca antes");
        b.historico_limpar(None).unwrap();
        assert!(!no_disco());
    }

    #[test]
    fn historico_limpa_so_o_periodo_e_remove_um() {
        let (b, _pasta) = novo();
        for i in 0..4 {
            b.historico_registrar(&format!("https://a.com/{i}"), "")
                .unwrap();
        }
        let v = b.historico(None, None, None).unwrap();
        b.historico_limpar(Some(v[1].quando)).unwrap();
        assert_eq!(b.historico(None, None, None).unwrap(), v[2..]);
        b.historico_remover(v[2].id).unwrap();
        assert_eq!(b.historico(None, None, None).unwrap(), v[3..]);
    }

    #[test]
    fn historico_antigo_sai_ao_abrir() {
        let (mut b, _pasta) = novo();
        b.con
            .execute(
                "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)
                    INSERT INTO historico (url, titulo, procura, quando)
                    SELECT 'https://a.com/' || i, '', '', i FROM n",
                [MAX_HISTORICO + 10],
            )
            .unwrap();
        b.arrumar().unwrap();
        let (total, primeira): (u32, i64) = b
            .con
            .query_row("SELECT count(*), min(quando) FROM historico", [], |l| {
                Ok((l.get(0)?, l.get(1)?))
            })
            .unwrap();
        assert_eq!((total, primeira), (MAX_HISTORICO, 11));
    }

    #[test]
    fn buscas_do_historico_usam_o_indice() {
        let (b, _pasta) = novo();
        let plano: String = b
            .con
            .query_row(
                "EXPLAIN QUERY PLAN SELECT id FROM historico WHERE quando < 9
                    AND instr(procura, 'x') > 0 ORDER BY quando DESC LIMIT 100",
                [],
                |l| l.get(3),
            )
            .unwrap();
        assert!(plano.contains("historico_quando"), "{plano}");
    }

    #[test]
    fn baixa_atualiza_e_nao_fica_andando_para_sempre() {
        let (mut b, _pasta) = novo();
        b.baixa_registrar(&baixa(1, Estado::Andando)).unwrap();
        b.baixa_registrar(&baixa(2, Estado::Andando)).unwrap();
        b.baixa_registrar(&baixa(1, Estado::Pronta)).unwrap();
        b.baixa_registrar(&baixa(1, Estado::Andando)).unwrap();
        b.arrumar().unwrap();
        let estados: Vec<_> = b
            .baixas()
            .unwrap()
            .into_iter()
            .map(|x| (x.id, x.estado))
            .collect();
        assert_eq!(estados, [(2, "falhou".into()), (1, "pronta".into())]);
        assert_eq!(b.baixas_interrompidas(), [2]);
        assert!(b.baixas_interrompidas().is_empty(), "uma vez só");
        b.arrumar().unwrap();
        assert!(
            b.baixas_interrompidas().is_empty(),
            "a que falhou já não anda"
        );
        b.baixa_esquecer(2).unwrap();
        assert_eq!(b.baixas().unwrap().len(), 1);
    }

    #[test]
    fn abas_sem_anonima_e_com_uma_ativa() {
        let (mut b, _pasta) = novo();
        let aba = |url: &str, ativa, anonima| Aba {
            url: url.into(),
            titulo: "t".into(),
            ativa,
            anonima,
        };
        let v = b
            .abas_guardar(&[
                aba("https://secreto.com/", true, true),
                aba("https://a.com/", true, false),
                aba("https://b.com/", true, false),
            ])
            .unwrap();
        assert_eq!(
            v,
            [
                aba("https://a.com/", true, false),
                aba("https://b.com/", false, false)
            ]
        );
        assert!(b.abas_guardar(&[]).unwrap().is_empty());
    }
}
