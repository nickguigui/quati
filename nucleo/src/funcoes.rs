//! Lista única do que a pessoa liga e desliga. "Sempre ligado" não entra aqui.

use crate::{Erro, Resultado};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Pacote {
    Simples,
    Completo,
    Zen,
}

struct Regra {
    id: &'static str,
    /// `false`: a interface mostra "chega depois", sem chave.
    disponivel: bool,
    depende: &'static [&'static str],
    pacotes: &'static [Pacote],
}

const fn regra(
    id: &'static str,
    disponivel: bool,
    depende: &'static [&'static str],
    pacotes: &'static [Pacote],
) -> Regra {
    Regra {
        id,
        disponivel,
        depende,
        pacotes,
    }
}

const TODOS: &[Pacote] = &[Pacote::Simples, Pacote::Completo, Pacote::Zen];
const COMPLETO: &[Pacote] = &[Pacote::Completo];
const COMPLETO_E_ZEN: &[Pacote] = &[Pacote::Completo, Pacote::Zen];
/// Só liga quando a pessoa pede, em qualquer pacote.
const NENHUM: &[Pacote] = &[];

/// Na ordem da tabela "Liga e desliga" do PROGRESSO.md.
const LISTA: &[Regra] = &[
    regra("abas", true, &[], TODOS),
    regra("favoritos", true, &[], TODOS),
    regra("historico", true, &[], TODOS),
    regra("downloads", true, &[], TODOS),
    regra("anonima", true, &["abas"], TODOS),
    regra("player_html", true, &[], TODOS),
    regra("sugestoes", false, &[], COMPLETO),
    regra("grupos_abas", false, &["abas"], COMPLETO),
    regra("barra_lateral", false, &[], COMPLETO_E_ZEN),
    regra("importacao", false, &[], TODOS),
    regra("zen", false, &[], COMPLETO_E_ZEN),
    regra("som_ambiente", false, &[], NENHUM),
    regra("lembretes", false, &[], NENHUM),
    regra("painel_desempenho", false, &[], COMPLETO),
    regra("limitadores", false, &[], NENHUM),
    regra("suspender_abas", true, &["abas"], TODOS),
    regra("ia", false, &[], NENHUM),
    regra("efeitos_sonoros", true, &[], NENHUM),
    regra("vibracao", true, &[], TODOS),
    regra("barra_some", false, &[], TODOS),
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Funcao {
    pub id: &'static str,
    pub ligada: bool,
    pub disponivel: bool,
    pub depende: &'static [&'static str],
    pub pacotes: &'static [Pacote],
}

/// O que a pessoa escolheu, por id. O que faltar vale como no pacote Simples.
///
/// Guarda também a escolha das funções que ainda não existem: quem aplicou o Completo recebe
/// as funções novas dele já ligadas quando chegarem. Até lá, `ligada` diz que não.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Escolhas(pub(crate) BTreeMap<String, bool>);

impl Escolhas {
    pub fn do_pacote(pacote: Pacote) -> Self {
        Self(
            LISTA
                .iter()
                .map(|r| (r.id.to_owned(), r.pacotes.contains(&pacote)))
                .collect(),
        )
    }

    pub fn listar(&self) -> Vec<Funcao> {
        LISTA
            .iter()
            .map(|r| Funcao {
                id: r.id,
                ligada: self.ligada(r.id),
                disponivel: r.disponivel,
                depende: r.depende,
                pacotes: r.pacotes,
            })
            .collect()
    }

    /// Só está ligada se existe, foi escolhida e tudo de que precisa também está.
    pub fn ligada(&self, id: &str) -> bool {
        achar(id).is_some_and(|r| {
            let escolhida = self
                .0
                .get(id)
                .copied()
                .unwrap_or_else(|| r.pacotes.contains(&Pacote::Simples));
            r.disponivel && escolhida && r.depende.iter().all(|d| self.ligada(d))
        })
    }

    pub fn exigir(&self, id: &str) -> Resultado<()> {
        self.ligada(id).then_some(()).ok_or(Erro::FuncaoDesligada)
    }

    /// Ligar leva junto o que ela precisa. Desligar leva junto o que precisa dela.
    pub fn mudar(&mut self, id: &str, ligada: bool) -> Resultado<()> {
        let alvo = achar(id).ok_or(Erro::NaoEncontrado)?;
        let grupo: Vec<&Regra> = LISTA
            .iter()
            .filter(|r| {
                r.id == alvo.id
                    || if ligada {
                        precisa(alvo, r.id)
                    } else {
                        precisa(r, alvo.id)
                    }
            })
            .collect();
        if !alvo.disponivel || (ligada && grupo.iter().any(|r| !r.disponivel)) {
            return Err(Erro::FuncaoIndisponivel);
        }
        for r in grupo {
            self.0.insert(r.id.to_owned(), ligada);
        }
        Ok(())
    }
}

fn achar(id: &str) -> Option<&'static Regra> {
    LISTA.iter().find(|r| r.id == id)
}

/// Direto ou por meio de outra.
fn precisa(regra: &Regra, id: &str) -> bool {
    regra
        .depende
        .iter()
        .any(|d| *d == id || achar(d).is_some_and(|r| precisa(r, id)))
}

#[cfg(test)]
mod testes {
    use super::*;

    fn ligadas(e: &Escolhas) -> Vec<&str> {
        let lista = e.listar();
        lista.iter().filter(|f| f.ligada).map(|f| f.id).collect()
    }

    const JA_EXISTEM: [&str; 9] = [
        "abas",
        "favoritos",
        "historico",
        "downloads",
        "anonima",
        "player_html",
        "suspender_abas",
        "efeitos_sonoros",
        "vibracao",
    ];
    const SO_QUANDO_PEDE: &str = "efeitos_sonoros";

    #[test]
    fn lista_coerente() {
        for (i, r) in LISTA.iter().enumerate() {
            assert!(LISTA[..i].iter().all(|o| o.id != r.id), "{} repetida", r.id);
            assert!(!precisa(r, r.id), "{} depende de si mesma", r.id);
            for d in r.depende {
                let d = achar(d).expect("dependência fora da lista");
                // Senão um pacote deixaria a função marcada e parada.
                assert!(r.pacotes.iter().all(|p| d.pacotes.contains(p)), "{}", r.id);
                assert!(d.disponivel || !r.disponivel, "{}", r.id);
            }
        }
        let existem: Vec<_> = LISTA
            .iter()
            .filter(|r| r.disponivel)
            .map(|r| r.id)
            .collect();
        assert_eq!(existem, JA_EXISTEM);
    }

    #[test]
    fn padrao_e_o_simples() {
        let padrao = Escolhas::default();
        assert_eq!(
            padrao.listar(),
            Escolhas::do_pacote(Pacote::Simples).listar()
        );
        let mut de_fabrica = JA_EXISTEM.to_vec();
        de_fabrica.retain(|id| *id != SO_QUANDO_PEDE);
        assert_eq!(ligadas(&padrao), de_fabrica);
    }

    #[test]
    fn so_liga_quando_a_pessoa_pede() {
        for id in [
            "lembretes",
            "limitadores",
            "ia",
            "efeitos_sonoros",
            "som_ambiente",
        ] {
            assert!(achar(id).unwrap().pacotes.is_empty(), "{id}");
            for p in TODOS {
                assert!(!Escolhas::do_pacote(*p).0[id], "{id}");
            }
        }
    }

    #[test]
    fn dependencias_vao_junto() {
        let mut e = Escolhas::default();
        e.mudar("abas", false).unwrap();
        for id in ["abas", "anonima", "suspender_abas"] {
            assert!(!e.ligada(id), "{id}");
        }
        assert!(e.ligada("historico"));

        e.mudar("anonima", true).unwrap();
        assert!(e.ligada("abas") && e.ligada("anonima"));
        assert!(!e.ligada("suspender_abas"), "ligar uma não liga as irmãs");
    }

    #[test]
    fn cada_funcao_liga_e_desliga() {
        for id in JA_EXISTEM {
            let mut e = Escolhas::default();
            e.mudar(id, false).unwrap();
            assert!(matches!(e.exigir(id), Err(Erro::FuncaoDesligada)), "{id}");
            e.mudar(id, true).unwrap();
            assert!(e.exigir(id).is_ok(), "{id}");
        }
    }

    #[test]
    fn o_que_nao_existe_nao_liga() {
        for r in LISTA.iter().filter(|r| !r.disponivel) {
            let mut e = Escolhas::do_pacote(Pacote::Completo);
            let antes = e.clone();
            assert!(matches!(e.mudar(r.id, true), Err(Erro::FuncaoIndisponivel)));
            assert_eq!(e, antes);
            assert!(!e.ligada(r.id), "{}", r.id);
        }
        assert!(matches!(
            Escolhas::default().mudar("xyz", true),
            Err(Erro::NaoEncontrado)
        ));
    }

    #[test]
    fn banco_incoerente_nao_liga_sozinho() {
        let mut e = Escolhas::default();
        e.0.insert("abas".into(), false);
        e.0.insert("anonima".into(), true);
        e.0.insert("ia".into(), true);
        assert!(!e.ligada("anonima") && !e.ligada("ia"));
    }
}
