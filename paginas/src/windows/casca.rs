//! O que é do Windows e não do WebView2: seletor de arquivo, programas, imagens e pastas passageiras.

use super::regras;
use crate::{Erro, Resultado};
use serde_json::{Value, json};
use std::{
    env,
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf},
    process,
    sync::atomic::{AtomicU32, Ordering},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::async_runtime;
use webview2_com::take_pwstr;
use windows::{
    Win32::{
        Foundation::{ERROR_CANCELLED, ERROR_NO_ASSOCIATION, HWND, RPC_E_CHANGED_MODE},
        Graphics::Imaging::{
            CLSID_WICImagingFactory, GUID_ContainerFormatJpeg, GUID_ContainerFormatPng,
            GUID_WICPixelFormat24bppBGR, GUID_WICPixelFormat32bppBGRA, IWICImagingFactory,
            WICBitmapEncoderNoCache, WICBitmapInterpolationModeFant, WICConvertBitmapSource,
            WICDecodeMetadataCacheOnDemand,
        },
        System::Com::{
            CLSCTX_INPROC_SERVER, COINIT, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
            COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize, IStream,
            STATFLAG_NONAME, STATSTG, STREAM_SEEK_SET,
        },
        UI::{
            Shell::{
                ASSOCF_IS_PROTOCOL, ASSOCSTR_FRIENDLYAPPNAME, AssocQueryStringW,
                Common::COMDLG_FILTERSPEC, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, FOS_NOCHANGEDIR,
                FileOpenDialog, IFileOpenDialog, ILFree, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC,
                SHCreateMemStream, SHELLEXECUTEINFOW, SHOpenFolderAndSelectItems,
                SHParseDisplayName, SIGDN_FILESYSPATH, ShellExecuteExW,
            },
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    },
    core::{HSTRING, PCWSTR, PWSTR, w},
};

const MAXIMO_RECEBIDO: u64 = 200 * 1024 * 1024;
const MAXIMO_SOM: u64 = 1024 * 1024;

/// O que a pessoa está escolhendo.
#[derive(Clone, Copy, PartialEq)]
pub enum Escolha {
    Pagina,
    /// Um MP3. O nome não conta: quem confere o conteúdo é o app.
    Som,
}

pub fn segundos() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn interno(e: impl std::fmt::Display) -> Erro {
    super::interno(e)
}

/// Seletor e Explorador de Arquivos pedem um fio só deles. No da janela, travariam a interface.
pub fn em_outro_fio<T: Send + 'static>(
    fazer: impl FnOnce() -> Resultado<T> + Send + 'static,
    pronto: impl FnOnce(Resultado<T>) + Send + 'static,
) {
    thread::spawn(move || {
        let modo = COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE;
        pronto(com_com(modo, fazer));
    });
}

fn com_com<T>(modo: COINIT, fazer: impl FnOnce() -> Resultado<T>) -> Resultado<T> {
    let ligou = unsafe { CoInitializeEx(None, modo) };
    // O fio já estava ligado de outro jeito, por outra parte do app. Serve assim mesmo.
    if ligou == RPC_E_CHANGED_MODE {
        return fazer();
    }
    ligou.ok().map_err(interno)?;
    let r = fazer();
    unsafe { CoUninitialize() };
    r
}

// ------------------------------------------------------------------- pastas passageiras

/// O que não pode sobrar no computador: o perfil das abas anônimas e as cópias recebidas.
///
/// Cada execução do app tem a sua pasta. O arquivo `.uso` ao lado fica aberto sem dividir com
/// ninguém, então só dá para apagar o de um app que já fechou, mesmo que tenha caído.
pub struct Temporario {
    pasta: PathBuf,
    _uso: Option<File>,
    ultimo: AtomicU32,
}

impl Temporario {
    pub fn novo(base: PathBuf) -> Self {
        let nome = format!("{}-{}", segundos(), process::id());
        let _ = fs::create_dir_all(&base);
        // Vem antes da pasta: pasta sem `.uso` é sempre sobra.
        let uso = OpenOptions::new()
            .write(true)
            .create_new(true)
            .share_mode(0)
            .open(base.join(format!("{nome}.uso")))
            .ok();
        let pasta = base.join(&nome);
        async_runtime::spawn_blocking(move || limpar_sobras(&base, &nome));
        Self {
            pasta,
            _uso: uso,
            ultimo: AtomicU32::new(0),
        }
    }

    /// Um caminho que ninguém usou ainda, em uma pasta que já existe.
    pub fn lugar(&self, nome: &str) -> io::Result<PathBuf> {
        fs::create_dir_all(&self.pasta)?;
        let n = self.ultimo.fetch_add(1, Ordering::Relaxed);
        Ok(self.pasta.join(format!("{n}-{nome}")))
    }
}

fn limpar_sobras(base: &Path, meu: &str) {
    let Ok(lista) = fs::read_dir(base) else {
        return;
    };
    for item in lista.flatten() {
        let nome = item.file_name().to_string_lossy().into_owned();
        let nome = nome.strip_suffix(".uso").unwrap_or(&nome);
        if nome == meu {
            continue;
        }
        match fs::remove_file(base.join(format!("{nome}.uso"))) {
            // Ainda aberto por outro Qoto.
            Err(e) if e.kind() != io::ErrorKind::NotFound => {}
            _ => {
                let _ = fs::remove_dir_all(base.join(nome));
            }
        }
    }
}

/// O WebView2 segura os arquivos até o processo dele terminar, um pouco depois de a última aba
/// fechar. Por isso insiste, e só dá certo quando não sobra ninguém para gravar de volta.
pub fn apagar_pasta(pasta: &Path) -> io::Result<()> {
    let limite = Instant::now() + Duration::from_secs(15);
    loop {
        match fs::remove_dir_all(pasta) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(e) if Instant::now() > limite => return Err(e),
            // Mesmo quando dá certo, confere na volta seguinte se a pasta não reapareceu.
            _ => thread::sleep(Duration::from_millis(200)),
        }
    }
}

// ----------------------------------------------------------------- arquivos que entram

/// O arquivo com que o Windows abriu o app, pelo "Abrir com".
pub fn do_abrir_com() -> Option<PathBuf> {
    regras::arquivo_pedido(env::args_os(), &env::current_dir().unwrap_or_default())
}

/// `None` se a pessoa desistir.
pub fn escolher(dono: isize, qual: Escolha) -> Resultado<Option<PathBuf>> {
    let (nome, filtro) = match qual {
        Escolha::Pagina => (w!("HTML, ZIP"), w!("*.html;*.htm;*.zip")),
        Escolha::Som => (w!("MP3"), w!("*.mp3")),
    };
    let mostrar = || unsafe {
        let janela: IFileOpenDialog =
            CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
        janela.SetFileTypes(&[COMDLG_FILTERSPEC {
            pszName: nome,
            pszSpec: filtro,
        }])?;
        janela.SetOptions(FOS_FORCEFILESYSTEM | FOS_FILEMUSTEXIST | FOS_NOCHANGEDIR)?;
        match janela.Show(Some(HWND(dono as _))) {
            Err(e) if e.code() == ERROR_CANCELLED.to_hresult() => return Ok(None),
            r => r?,
        }
        let caminho = janela.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
        Ok(Some(PathBuf::from(take_pwstr(caminho))))
    };
    mostrar().map_err(|e: windows::core::Error| interno(e))
}

/// Copia para uma pasta do app: o original pode mudar ou sumir enquanto é lido.
pub fn receber(origem: &Path, qual: Escolha, temporario: &Temporario) -> Resultado<Value> {
    let nome = nome_de(origem);
    if qual == Escolha::Pagina && !regras::e_html_ou_zip(&nome) {
        return Err(Erro::ArquivoRecusado);
    }
    let maximo = match qual {
        Escolha::Pagina => MAXIMO_RECEBIDO,
        Escolha::Som => MAXIMO_SOM,
    };
    // Conteúdo e nada mais: "só leitura" e outras marcas do original atrapalhariam apagar a cópia.
    let copiar = || -> io::Result<Option<PathBuf>> {
        let fim = regras::extensao(&nome).unwrap_or_default();
        let destino = temporario.lugar(&format!("recebido.{fim}"))?;
        let mut origem = File::open(origem)?.take(maximo + 1);
        if io::copy(&mut origem, &mut File::create_new(&destino)?)? > maximo {
            fs::remove_file(&destino)?;
            return Ok(None);
        }
        Ok(Some(destino))
    };
    match copiar() {
        Ok(Some(caminho)) => Ok(json!({ "caminho": caminho, "nome": nome })),
        Ok(None) => Err(Erro::ArquivoGrande),
        Err(_) => Err(Erro::ArquivoRecusado),
    }
}

fn nome_de(caminho: &Path) -> String {
    caminho
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

// ----------------------------------------------------------------------- programas

/// Entrega um link ao programa dele. Sem programa, o próprio Windows explica e oferece a loja.
pub fn abrir_externo(link: &str) -> Resultado<()> {
    executar(&HSTRING::from(link), SEE_MASK_NOASYNC)
}

/// O arquivo baixado abre só se for de um tipo que apenas mostra algo. O resto aparece na pasta, e
/// quem decide executar é a pessoa.
pub fn abrir_baixado(caminho: &Path) -> Resultado<()> {
    if !caminho.is_file() {
        return Err(Erro::NaoEncontrado);
    }
    let texto = HSTRING::from(caminho);
    if regras::abre_direto(&nome_de(caminho)) {
        executar(&texto, SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI)
    } else {
        mostrar_na_pasta(&texto)
    }
}

fn executar(alvo: &HSTRING, modo: u32) -> Resultado<()> {
    let mut pedido = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: modo,
        lpVerb: w!("open"),
        lpFile: PCWSTR(alvo.as_ptr()),
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    match unsafe { ShellExecuteExW(&mut pedido) } {
        Err(e) if e.code() == ERROR_NO_ASSOCIATION.to_hresult() => Err(Erro::SemSuporte),
        // A pessoa desistiu em uma janela do Windows.
        Err(e) if e.code() == ERROR_CANCELLED.to_hresult() => Ok(()),
        r => r.map_err(interno),
    }
}

fn mostrar_na_pasta(caminho: &HSTRING) -> Resultado<()> {
    unsafe {
        let mut item = std::ptr::null_mut();
        SHParseDisplayName(caminho, None, &mut item, 0, None).map_err(interno)?;
        let r = SHOpenFolderAndSelectItems(item, None, 0);
        ILFree(Some(item));
        r.map_err(interno)
    }
}

/// Nome do programa que abriria o link, para a pessoa saber antes de aceitar.
pub fn programa_de(link: &str) -> Option<String> {
    let esquema = HSTRING::from(link.split(':').next()?);
    let mut letras = [0u16; 200];
    let mut quantas = letras.len() as u32;
    unsafe {
        AssocQueryStringW(
            ASSOCF_IS_PROTOCOL,
            ASSOCSTR_FRIENDLYAPPNAME,
            &esquema,
            None,
            Some(PWSTR(letras.as_mut_ptr())),
            &mut quantas,
        )
    }
    .ok()
    .ok()?;
    let fim = letras.iter().position(|l| *l == 0)?;
    Some(String::from_utf16_lossy(&letras[..fim])).filter(|n| !n.is_empty())
}

/// O WebView2 já costuma marcar o que baixa. Se não marcou, marca aqui: é por isto que o Windows
/// avisa antes de abrir algo que veio da internet. Pendrives antigos não guardam a marca.
pub fn marcar_da_internet(caminho: &Path) {
    let mut marca = caminho.as_os_str().to_owned();
    marca.push(":Zone.Identifier");
    if let Ok(mut arquivo) = File::create_new(marca) {
        let _ = arquivo.write_all(b"[ZoneTransfer]\r\nZoneId=3\r\n");
    }
}

// ------------------------------------------------------------------------- imagens

/// Os dois únicos formatos que a interface aceita.
#[derive(Clone, Copy)]
pub enum Formato {
    Png,
    Jpeg,
}

/// Diminui a imagem até a largura dada e grava de novo. Nunca aumenta.
pub fn reduzir(imagem: &[u8], largura: u32, formato: Formato) -> Resultado<Vec<u8>> {
    let (recipiente, pontos) = match formato {
        Formato::Png => (GUID_ContainerFormatPng, GUID_WICPixelFormat32bppBGRA),
        Formato::Jpeg => (GUID_ContainerFormatJpeg, GUID_WICPixelFormat24bppBGR),
    };
    let gravar = || unsafe {
        let fabrica: IWICImagingFactory =
            CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)?;
        let entrada = fabrica.CreateStream()?;
        entrada.InitializeFromMemory(imagem)?;
        let leitor = fabrica.CreateDecoderFromStream(
            &entrada,
            std::ptr::null(),
            WICDecodeMetadataCacheOnDemand,
        )?;
        let quadro = leitor.GetFrame(0)?;
        let (mut l, mut a) = (0, 0);
        quadro.GetSize(&mut l, &mut a)?;
        let nova_l = largura.min(l).max(1);
        let nova_a = (u64::from(a) * u64::from(nova_l) / u64::from(l.max(1))).max(1) as u32;
        let menor = fabrica.CreateBitmapScaler()?;
        menor.Initialize(&quadro, nova_l, nova_a, WICBitmapInterpolationModeFant)?;
        let pronta = WICConvertBitmapSource(&pontos, &menor)?;

        let saida = fluxo(&[])?;
        let gravador = fabrica.CreateEncoder(&recipiente, std::ptr::null())?;
        gravador.Initialize(&saida, WICBitmapEncoderNoCache)?;
        let mut folha = None;
        gravador.CreateNewFrame(&mut folha, std::ptr::null_mut())?;
        let folha = folha.ok_or_else(windows::core::Error::empty)?;
        folha.Initialize(None)?;
        folha.SetSize(nova_l, nova_a)?;
        let mut aceito = pontos;
        folha.SetPixelFormat(&mut aceito)?;
        folha.WriteSource(&pronta, std::ptr::null())?;
        folha.Commit()?;
        gravador.Commit()?;
        ler(&saida)
    };
    com_com(COINIT_MULTITHREADED, || {
        gravar().map_err(|e: windows::core::Error| interno(e))
    })
}

/// Um fluxo na memória, já com o conteúdo.
pub fn fluxo(conteudo: &[u8]) -> windows::core::Result<IStream> {
    unsafe { SHCreateMemStream(Some(conteudo)) }.ok_or_else(windows::core::Error::empty)
}

pub fn ler(origem: &IStream) -> windows::core::Result<Vec<u8>> {
    unsafe {
        let mut dados = STATSTG::default();
        origem.Stat(&mut dados, STATFLAG_NONAME)?;
        let mut bytes = vec![0u8; dados.cbSize as usize];
        origem.Seek(0, STREAM_SEEK_SET, None)?;
        let mut lidos = 0;
        origem
            .Read(
                bytes.as_mut_ptr().cast(),
                bytes.len() as u32,
                Some(&mut lidos),
            )
            .ok()?;
        bytes.truncate(lidos as usize);
        Ok(bytes)
    }
}
