//! O pedaço de download que ficou em Downloads porque o app fechou no meio, com o nome certo, como se
//! estivesse bom. Aqui só há contas e arquivos, sem nada do Windows: os testes rodam em qualquer sistema.
//!
//! A pasta é da pessoa. Só sai o que o app anotou enquanto baixava, o banco também tinha como em
//! andamento, e ninguém mexeu desde então. Na dúvida, fica.

use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs, io,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

/// O motor ainda pode acertar a hora do arquivo ao fechar, logo depois da última anotação.
const FOLGA: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Nota {
    caminho: PathBuf,
    /// Quanto o arquivo ocupava, medido no disco e não pelo que o motor disse ter recebido.
    tamanho: u64,
    /// -1 se o site não disse.
    total: i64,
    /// Quando foi medido, em segundos desde 1970.
    quando: u64,
}

type Notas = BTreeMap<u32, Nota>;

/// As baixas em andamento, em um arquivo ao lado da lista das prontas.
pub struct Caderno {
    arquivo: PathBuf,
    /// O que ficou da última vez em que o app abriu.
    antigas: Mutex<Notas>,
    andando: Mutex<Notas>,
    escrita: Mutex<()>,
}

impl Caderno {
    pub fn novo(arquivo: PathBuf) -> Self {
        let antigas = fs::read(&arquivo)
            .ok()
            .and_then(|texto| serde_json::from_slice(&texto).ok())
            .unwrap_or_default();
        Self {
            arquivo,
            antigas: Mutex::new(antigas),
            andando: Mutex::default(),
            escrita: Mutex::default(),
        }
    }

    /// Uma baixa começou. Só vai para o disco na primeira medida.
    pub fn comecar(&self, id: u32, caminho: PathBuf) {
        let nota = Nota {
            caminho,
            tamanho: 0,
            total: -1,
            quando: segundos(SystemTime::now()),
        };
        travar(&self.andando).insert(id, nota);
    }

    /// Mede o arquivo e grava. Vai ao disco: fora do fio da janela.
    pub fn medir(&self, id: u32, total: i64) {
        let Some(caminho) = travar(&self.andando).get(&id).map(|n| n.caminho.clone()) else {
            return;
        };
        let tamanho = fs::metadata(caminho).map_or(0, |m| m.len());
        // A baixa pode ter terminado enquanto isso. Uma que terminou não volta para a lista.
        if let Some(nota) = travar(&self.andando).get_mut(&id) {
            nota.tamanho = tamanho;
            nota.total = total;
            nota.quando = segundos(SystemTime::now());
        }
        self.gravar();
    }

    /// Terminou, bem ou mal. Falta `gravar`, fora do fio da janela.
    pub fn terminar(&self, id: u32) {
        travar(&self.andando).remove(&id);
    }

    pub fn gravar(&self) {
        // Quem escreve por último leva sempre o estado mais novo.
        let _vez = travar(&self.escrita);
        let notas = travar(&self.andando).clone();
        if notas.is_empty() {
            let _ = fs::remove_file(&self.arquivo);
            return;
        }
        // Primeiro ao lado: se o computador desligar no meio, a lista velha continua inteira.
        let nova = self.arquivo.with_extension("novo");
        if let Ok(texto) = serde_json::to_vec(&notas)
            && fs::write(&nova, texto).is_ok()
        {
            let _ = fs::rename(nova, &self.arquivo);
        }
    }

    /// Uma vez só, ao abrir. `interrompidas`: o que o banco tinha como em andamento quando o app fechou.
    /// `pasta`: a de Downloads. Devolve o que apagou.
    pub fn apagar_sobras(&self, interrompidas: &[u32], pasta: &Path) -> Vec<PathBuf> {
        let mut antigas = std::mem::take(&mut *travar(&self.antigas));
        antigas.retain(|id, nota| {
            interrompidas.contains(id)
                && e_sobra(nota, pasta).unwrap_or(false)
                // Aberto em outro programa, o Windows recusa, e ele fica.
                && fs::remove_file(&nota.caminho).is_ok()
        });
        self.gravar();
        antigas.into_values().map(|n| n.caminho).collect()
    }
}

/// Se o arquivo ainda é, sem dúvida, o pedaço que o app deixou.
fn e_sobra(nota: &Nota, pasta: &Path) -> io::Result<bool> {
    // Já tinha chegado tudo, e só faltou o app saber.
    let inteiro = u64::try_from(nota.total).is_ok_and(|total| total > 0 && nota.tamanho >= total);
    if inteiro || nota.caminho.parent() != Some(pasta) {
        return Ok(false);
    }
    // Um atalho leva a outro arquivo, e uma pasta nunca foi download.
    let agora = fs::symlink_metadata(&nota.caminho)?;
    let mexido = segundos(agora.modified()?) > nota.quando + FOLGA.as_secs();
    Ok(agora.is_file() && agora.len() == nota.tamanho && !mexido)
}

fn segundos(quando: SystemTime) -> u64 {
    quando
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn travar<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod testes {
    use super::*;
    use tempfile::TempDir;

    const ID: u32 = 7;

    struct Cena {
        _raiz: TempDir,
        lista: PathBuf,
        downloads: PathBuf,
        arquivo: PathBuf,
    }

    /// O app baixou 5 de 10 bytes, anotou e caiu.
    fn cena() -> Cena {
        cena_com(10)
    }

    fn cena_com(total: i64) -> Cena {
        let raiz = tempfile::tempdir().unwrap();
        let downloads = raiz.path().join("Downloads");
        fs::create_dir(&downloads).unwrap();
        let cena = Cena {
            lista: raiz.path().join("andando.json"),
            arquivo: downloads.join("filme.mp4"),
            downloads,
            _raiz: raiz,
        };
        let antes = Caderno::novo(cena.lista.clone());
        antes.comecar(ID, cena.arquivo.clone());
        fs::write(&cena.arquivo, b"metad").unwrap();
        antes.medir(ID, total);
        cena
    }

    impl Cena {
        /// O app abre de novo.
        fn abrir(&self, interrompidas: &[u32]) -> Vec<PathBuf> {
            Caderno::novo(self.lista.clone()).apagar_sobras(interrompidas, &self.downloads)
        }

        fn fica(&self, interrompidas: &[u32], porque: &str) {
            assert!(self.abrir(interrompidas).is_empty(), "{porque}");
            assert!(self.arquivo.exists(), "{porque}");
        }

        fn mudar_nota(&self, mudar: impl FnOnce(&mut Nota)) {
            let mut notas: Notas = serde_json::from_slice(&fs::read(&self.lista).unwrap()).unwrap();
            mudar(notas.get_mut(&ID).unwrap());
            fs::write(&self.lista, serde_json::to_vec(&notas).unwrap()).unwrap();
        }
    }

    #[test]
    fn a_sobra_sai_uma_vez_so() {
        for total in [10, -1] {
            let c = cena_com(total);
            assert_eq!(c.abrir(&[ID]), std::slice::from_ref(&c.arquivo));
            assert!(!c.arquivo.exists());
            assert!(!c.lista.exists(), "nada mais para lembrar");
            // A pessoa baixou de novo, por outro programa, e deu o mesmo tamanho.
            fs::write(&c.arquivo, b"metad").unwrap();
            c.fica(&[ID], "o app já esqueceu esta");
        }
    }

    #[test]
    fn so_sai_o_que_o_banco_tinha_como_em_andamento() {
        cena().fica(&[], "o banco não sabe dela");
        cena().fica(&[ID + 1], "o banco fala de outra");
    }

    #[test]
    fn sem_nota_do_app_nada_sai() {
        let c = cena();
        fs::remove_file(&c.lista).unwrap();
        c.fica(&[ID], "sem lista");
        fs::write(&c.lista, b"{ estragada").unwrap();
        c.fica(&[ID], "lista que não se lê");
    }

    #[test]
    fn outro_tamanho_fica() {
        for conteudo in [
            &b"metade"[..],
            b"meta",
            b"",
            b"filme inteiro, baixado por outro",
        ] {
            let c = cena();
            fs::write(&c.arquivo, conteudo).unwrap();
            c.fica(&[ID], "não é mais o que o app gravou");
        }
    }

    #[test]
    fn arquivo_inteiro_fica() {
        cena_com(5).fica(&[ID], "chegou tudo, só faltou o app saber");
        cena_com(3).fica(&[ID], "passou do que o site disse");
    }

    #[test]
    fn mexido_depois_fica_mesmo_com_o_mesmo_tamanho() {
        let c = cena();
        c.mudar_nota(|n| n.quando -= 3600);
        c.fica(&[ID], "alguém gravou nele uma hora depois");
    }

    #[test]
    fn fora_de_downloads_fica() {
        let c = cena();
        // A pessoa mudou a pasta, ou a lista foi adulterada.
        let outra = c.downloads.with_file_name("Documentos");
        fs::create_dir(&outra).unwrap();
        let documento = outra.join("tese.doc");
        fs::write(&documento, b"metad").unwrap();
        c.mudar_nota(|n| n.caminho = documento.clone());
        c.fica(&[ID], "outra pasta");
        assert!(documento.exists());

        let c = cena();
        let dentro = c.downloads.join("pasta");
        fs::create_dir(&dentro).unwrap();
        let guardado = dentro.join("filme.mp4");
        fs::write(&guardado, b"metad").unwrap();
        c.mudar_nota(|n| n.caminho = guardado.clone());
        c.fica(&[ID], "nem em uma pasta dentro dela");
        assert!(guardado.exists());

        let c = cena();
        let torto = c.downloads.join("..").join("tese.doc");
        fs::write(&torto, b"metad").unwrap();
        c.mudar_nota(|n| n.caminho = torto.clone());
        c.fica(&[ID], "nem saindo dela por `..`");
        assert!(torto.exists());
    }

    #[test]
    fn pasta_com_o_mesmo_nome_fica() {
        let c = cena();
        fs::remove_file(&c.arquivo).unwrap();
        fs::create_dir(&c.arquivo).unwrap();
        c.mudar_nota(|n| n.tamanho = fs::metadata(&c.arquivo).unwrap().len());
        c.fica(&[ID], "não é um arquivo");
    }

    #[cfg(unix)]
    #[test]
    fn atalho_fica_e_o_alvo_tambem() {
        let c = cena();
        let alvo = c.downloads.with_file_name("tese.doc");
        fs::write(&alvo, b"metad").unwrap();
        fs::remove_file(&c.arquivo).unwrap();
        std::os::unix::fs::symlink(&alvo, &c.arquivo).unwrap();
        c.fica(&[ID], "aponta para um arquivo da pessoa");
        assert!(alvo.exists());
    }

    #[test]
    fn a_que_terminou_nao_deixa_nota() {
        let c = cena();
        let agora = Caderno::novo(c.lista.clone());
        agora.comecar(8, c.arquivo.clone());
        agora.medir(8, 10);
        agora.terminar(8);
        // Uma medida atrasada, de outro fio.
        agora.medir(8, 10);
        agora.gravar();
        c.fica(
            &[ID, 8],
            "nem a nova, nem a velha que a lista nova substituiu",
        );
    }

    #[test]
    fn limpar_nao_esquece_a_que_esta_andando_agora() {
        let c = cena();
        let agora = Caderno::novo(c.lista.clone());
        let nova = c.downloads.join("musica.mp3");
        agora.comecar(9, nova.clone());
        fs::write(&nova, b"mus").unwrap();
        // Mesmo que alguém peça: ela é desta vez, e não da outra.
        assert_eq!(
            agora.apagar_sobras(&[ID, 9], &c.downloads),
            std::slice::from_ref(&c.arquivo)
        );
        assert!(nova.exists());
        agora.medir(9, 10);
        assert_eq!(c.abrir(&[9]), [nova], "caiu de novo, e é a vez dela");
    }
}
