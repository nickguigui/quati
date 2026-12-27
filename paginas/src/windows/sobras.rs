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
    /// De qual arquivo é a primeira medida. Falta se o disco não conta, ou em uma lista mais antiga.
    #[serde(default)]
    marca: Option<Marca>,
}

/// O que separa este arquivo de outro com o mesmo nome.
///
/// A data de criação sozinha não basta. Quando um arquivo sai e outro com o mesmo nome aparece em até 15
/// segundos, o Windows dá ao novo a data do velho. O número é do disco, e não passa ao novo: o NTFS conta
/// nele quantas vezes o lugar já foi usado.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
struct Marca {
    /// Em bilionésimos de segundo desde 1970.
    criado: u64,
    numero: u64,
}

impl Marca {
    fn de(caminho: &Path) -> Option<Self> {
        let criado = fs::symlink_metadata(caminho).ok()?.created().ok()?;
        let criado = criado.duration_since(UNIX_EPOCH).ok()?.as_nanos();
        Some(Self {
            criado: criado.try_into().ok()?,
            numero: numero(caminho).filter(|n| *n != 0)?,
        })
    }
}

#[cfg(windows)]
fn numero(caminho: &Path) -> Option<u64> {
    use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};
    use windows::Win32::{
        Foundation::HANDLE,
        Storage::FileSystem::{
            BY_HANDLE_FILE_INFORMATION, FILE_FLAG_OPEN_REPARSE_POINT, GetFileInformationByHandle,
        },
    };
    // Sem pedir para ler nem escrever, abre mesmo com o motor gravando nele.
    let arquivo = fs::OpenOptions::new()
        .access_mode(0)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT.0)
        .open(caminho)
        .ok()?;
    let mut dados = BY_HANDLE_FILE_INFORMATION::default();
    unsafe { GetFileInformationByHandle(HANDLE(arquivo.as_raw_handle()), &mut dados) }.ok()?;
    Some(u64::from(dados.nFileIndexHigh) << 32 | u64::from(dados.nFileIndexLow))
}

#[cfg(unix)]
fn numero(caminho: &Path) -> Option<u64> {
    use std::os::unix::fs::MetadataExt;
    Some(fs::symlink_metadata(caminho).ok()?.ino())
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
            marca: None,
        };
        travar(&self.andando).insert(id, nota);
    }

    /// Mede o arquivo e grava. Vai ao disco: fora do fio da janela.
    pub fn medir(&self, id: u32, total: i64) {
        let Some(caminho) = travar(&self.andando).get(&id).map(|n| n.caminho.clone()) else {
            return;
        };
        let tamanho = fs::metadata(&caminho).map_or(0, |m| m.len());
        let marca = Marca::de(&caminho);
        // A baixa pode ter terminado enquanto isso. Uma que terminou não volta para a lista.
        if let Some(nota) = travar(&self.andando).get_mut(&id) {
            nota.tamanho = tamanho;
            nota.total = total;
            nota.quando = segundos(SystemTime::now());
            // Vale a primeira. Se o arquivo virar outro no meio da baixa, a marca não bate, e ele fica.
            nota.marca = nota.marca.or(marca);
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
    let (marca, tamanho) = (nota.marca.as_ref(), agora.len());
    let igual = tamanho == nota.tamanho;
    // Chegou mais entre a última nota e a queda. Aí só a marca diz que ainda é o mesmo arquivo.
    let cresceu = marca.is_some()
        && tamanho > nota.tamanho
        && u64::try_from(nota.total).is_ok_and(|total| tamanho < total);
    // Outro programa pode ter posto o dele no lugar, até com o mesmo tamanho.
    let outro = marca.is_some_and(|m| Marca::de(&nota.caminho).as_ref() != Some(m));
    Ok(agora.is_file() && !mexido && !outro && (igual || cresceu))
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

        /// Dados que o motor gravou no mesmo arquivo depois da última nota.
        fn chegar(&self, mais: &[u8]) {
            use std::io::Write;
            let mut arquivo = fs::OpenOptions::new()
                .append(true)
                .open(&self.arquivo)
                .unwrap();
            arquivo.write_all(mais).unwrap();
        }

        /// Outro arquivo no lugar. Os dois existem juntos, e o disco não repete o número.
        fn trocar_por(&self, conteudo: &[u8]) {
            let outro = self.downloads.join("outro");
            fs::write(&outro, conteudo).unwrap();
            fs::rename(outro, &self.arquivo).unwrap();
        }

        fn fica(&self, interrompidas: &[u32], porque: &str) {
            assert!(self.abrir(interrompidas).is_empty(), "{porque}");
            assert!(self.arquivo.exists(), "{porque}");
        }

        /// Uma nota sem marca e com o tamanho certo, para o teste depender só do resto.
        fn apontar(&self, caminho: &Path) {
            self.mudar_nota(|n| {
                n.caminho = caminho.to_owned();
                n.tamanho = fs::symlink_metadata(caminho).unwrap().len();
                n.marca = None;
            });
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
        for conteudo in [&b"meta"[..], b"", b"filme inteiro, baixado por outro"] {
            let c = cena();
            fs::write(&c.arquivo, conteudo).unwrap();
            c.fica(&[ID], "não é mais o que o app gravou");
        }
    }

    #[test]
    fn o_que_chegou_depois_da_ultima_nota_nao_salva_a_sobra() {
        let c = cena();
        c.chegar(b"e+");
        assert_eq!(c.abrir(&[ID]), std::slice::from_ref(&c.arquivo));
        assert!(!c.arquivo.exists());
    }

    #[test]
    fn maior_que_a_nota_so_sai_abaixo_do_total() {
        for total in [-1, 0, 6, 7] {
            let c = cena_com(total);
            c.chegar(b"e+");
            c.fica(&[ID], &format!("total {total}, com 7 no disco"));
        }
    }

    #[test]
    fn maior_que_a_nota_e_mexido_depois_fica() {
        let c = cena();
        c.chegar(b"e+");
        c.mudar_nota(|n| n.quando -= 3600);
        c.fica(&[ID], "uma hora depois");
    }

    #[test]
    fn sem_marca_so_vale_o_tamanho_igual() {
        let c = cena();
        c.mudar_nota(|n| n.marca = None);
        c.chegar(b"e+");
        c.fica(&[ID], "não há como saber se é o mesmo");

        // Uma lista gravada antes de a marca existir.
        let c = cena();
        let mut lista: serde_json::Value =
            serde_json::from_slice(&fs::read(&c.lista).unwrap()).unwrap();
        let nota = lista[ID.to_string()].as_object_mut().unwrap();
        assert!(nota.remove("marca").unwrap().is_object());
        fs::write(&c.lista, lista.to_string()).unwrap();
        assert_eq!(c.abrir(&[ID]), std::slice::from_ref(&c.arquivo));
    }

    #[test]
    fn outro_arquivo_com_o_mesmo_nome_fica() {
        // Do mesmo tamanho da nota, e maior.
        for conteudo in [b"outro".as_slice(), b"metade+"] {
            let c = cena();
            c.trocar_por(conteudo);
            c.fica(&[ID], "é de outro programa");

            // No Windows, este nasce com a data de criação do que saiu.
            let c = cena();
            fs::remove_file(&c.arquivo).unwrap();
            fs::write(&c.arquivo, conteudo).unwrap();
            c.fica(&[ID], "baixado de novo por outro programa, logo depois");
        }
    }

    /// O Windows dá a data do que saiu ao que entra no lugar dele logo depois.
    #[test]
    fn data_de_criacao_e_numero_precisam_bater_os_dois() {
        for mais in [&b""[..], b"e+"] {
            let c = cena();
            c.chegar(mais);
            c.mudar_nota(|n| n.marca.as_mut().unwrap().numero += 1);
            c.fica(&[ID], "a data é a mesma, e o arquivo é outro");
            let c = cena();
            c.chegar(mais);
            c.mudar_nota(|n| n.marca.as_mut().unwrap().criado -= 1);
            c.fica(&[ID], "nem o número sozinho");
        }
    }

    #[test]
    fn vale_a_marca_da_primeira_medida() {
        let c = cena();
        let agora = Caderno::novo(c.lista.clone());
        agora.comecar(8, c.arquivo.clone());
        agora.medir(8, 10);
        c.trocar_por(b"meta");
        agora.medir(8, 10);
        c.chegar(b"de");
        c.fica(&[8], "trocado no meio da baixa");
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
        c.apontar(&documento);
        c.fica(&[ID], "outra pasta");
        assert!(documento.exists());

        let c = cena();
        let dentro = c.downloads.join("pasta");
        fs::create_dir(&dentro).unwrap();
        let guardado = dentro.join("filme.mp4");
        fs::write(&guardado, b"metad").unwrap();
        c.apontar(&guardado);
        c.fica(&[ID], "nem em uma pasta dentro dela");
        assert!(guardado.exists());

        let c = cena();
        let torto = c.downloads.join("..").join("tese.doc");
        fs::write(&torto, b"metad").unwrap();
        c.apontar(&torto);
        c.fica(&[ID], "nem saindo dela por `..`");
        assert!(torto.exists());
    }

    #[test]
    fn pasta_com_o_mesmo_nome_fica() {
        let c = cena_com(-1);
        fs::remove_file(&c.arquivo).unwrap();
        fs::create_dir(&c.arquivo).unwrap();
        c.apontar(&c.arquivo);
        c.fica(&[ID], "não é um arquivo");
    }

    #[cfg(unix)]
    #[test]
    fn atalho_fica_e_o_alvo_tambem() {
        let c = cena_com(-1);
        let alvo = c.downloads.with_file_name("tese.doc");
        fs::write(&alvo, b"metad").unwrap();
        fs::remove_file(&c.arquivo).unwrap();
        std::os::unix::fs::symlink(&alvo, &c.arquivo).unwrap();
        c.apontar(&c.arquivo);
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
