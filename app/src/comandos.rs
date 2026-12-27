//! Os comandos da tabela "Comandos do app" do FASE-1.md.

use crate::{
    erro::{Erro, Resultado},
    estado::Estado,
};
use qoto_nucleo::{
    Erro as ErroNucleo, Resultado as ResultadoNucleo,
    banco::{Aba, Baixa, BaixaGuardada, Banco, Estado as EstadoDaBaixa, Favorito, Recente, Visita},
    config::{
        Animacoes, Barra, Busca, Config, Destaque, Estilo, Idioma, Modo, Mudanca, Noite,
        Organizacao, Sons, Tema, Vidro,
    },
    destino::{self, Destino},
    funcoes::{Escolhas, Funcao, Pacote},
    sons::{Som, Tipo},
};
use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime, async_runtime::spawn_blocking, command, ipc::Response};
use tauri_plugin_paginas::{Arquivo, Erro as ErroPaginas, Paginas, conferir_escutas};

/// A resposta de quem não tem o que devolver: `{}`.
#[derive(Serialize)]
pub struct Nada {}

#[derive(Serialize)]
pub struct Aberta {
    aba: u32,
}

/// Disco e banco nunca rodam na linha principal.
async fn fora<R: Runtime, T: Send + 'static>(
    app: &AppHandle<R>,
    tarefa: impl FnOnce(&Estado) -> ResultadoNucleo<T> + Send + 'static,
) -> Resultado<T> {
    let app = app.clone();
    spawn_blocking(move || Ok(tarefa(Estado::de(&app)?)?)).await?
}

async fn no_banco<R: Runtime, T: Send + 'static>(
    app: &AppHandle<R>,
    tarefa: impl FnOnce(&mut Banco) -> ResultadoNucleo<T> + Send + 'static,
) -> Resultado<T> {
    fora(app, |e| e.com_banco(tarefa)).await
}

/// Só com a função ligada. Os que apagam usam `no_banco`: a pessoa pode desligar o histórico
/// e ainda querer apagar o que ficou.
async fn na_funcao<R: Runtime, T: Send + 'static>(
    app: &AppHandle<R>,
    funcao: &'static str,
    tarefa: impl FnOnce(&mut Banco) -> ResultadoNucleo<T> + Send + 'static,
) -> Resultado<T> {
    fora(app, move |e| e.com_funcao(funcao, tarefa)).await
}

#[command]
pub async fn config_ler<R: Runtime>(app: AppHandle<R>) -> Resultado<Config> {
    no_banco(&app, |b| b.config()).await
}

#[command]
#[allow(clippy::too_many_arguments)]
pub async fn config_mudar<R: Runtime>(
    app: AppHandle<R>,
    idioma: Option<Idioma>,
    busca: Option<Busca>,
    animacoes: Option<Animacoes>,
    modo: Option<Modo>,
    tema: Option<Tema>,
    noite: Option<Noite>,
    estilo: Option<Estilo>,
    vidro: Option<Vidro>,
    destaque: Option<Destaque>,
    barra: Option<Barra>,
    organizacao: Option<Organizacao>,
    sons: Option<Sons>,
    primeira_vez: Option<bool>,
) -> Resultado<Config> {
    let mudanca = Mudanca {
        idioma,
        busca,
        animacoes,
        modo,
        tema,
        noite,
        estilo,
        vidro,
        destaque,
        barra,
        organizacao,
        sons,
        primeira_vez,
    };
    no_banco(&app, |b| b.config_mudar(mudanca)).await
}

#[command]
pub async fn funcoes_listar<R: Runtime>(app: AppHandle<R>) -> Resultado<Vec<Funcao>> {
    no_banco(&app, |b| Ok(b.escolhas()?.listar())).await
}

#[command]
pub async fn funcao_ligar<R: Runtime>(
    app: AppHandle<R>,
    id: String,
    ligada: bool,
) -> Resultado<Vec<Funcao>> {
    let lista = no_banco(&app, move |b| {
        let mut escolhas = b.escolhas()?;
        escolhas.mudar(&id, ligada)?;
        b.escolhas_guardar(&escolhas)?;
        Ok(escolhas.listar())
    })
    .await?;
    conferir_escutas(&app).await;
    Ok(lista)
}

#[command]
pub async fn pacote_aplicar<R: Runtime>(
    app: AppHandle<R>,
    pacote: Pacote,
) -> Resultado<Vec<Funcao>> {
    trocar_escolhas(&app, Escolhas::do_pacote(pacote)).await
}

#[command]
pub async fn funcoes_padrao<R: Runtime>(app: AppHandle<R>) -> Resultado<Vec<Funcao>> {
    trocar_escolhas(&app, Escolhas::default()).await
}

async fn trocar_escolhas<R: Runtime>(
    app: &AppHandle<R>,
    escolhas: Escolhas,
) -> Resultado<Vec<Funcao>> {
    let lista = no_banco(app, move |b| {
        b.escolhas_guardar(&escolhas)?;
        Ok(escolhas.listar())
    })
    .await?;
    conferir_escutas(app).await;
    Ok(lista)
}

/// Abrir páginas é sempre ligado: sem banco, vale o buscador padrão.
#[command]
pub async fn destino<R: Runtime>(app: AppHandle<R>, texto: String) -> Resultado<Destino> {
    fora(&app, move |e| {
        let config = e.com_banco(|b| b.config()).unwrap_or_default();
        destino::escolher(&texto, config.busca)
    })
    .await
}

#[command]
pub async fn favoritos_listar<R: Runtime>(app: AppHandle<R>) -> Resultado<Vec<Favorito>> {
    na_funcao(&app, "favoritos", |b| b.favoritos()).await
}

#[command]
pub async fn favorito_criar<R: Runtime>(
    app: AppHandle<R>,
    url: String,
    titulo: String,
) -> Resultado<Favorito> {
    na_funcao(&app, "favoritos", move |b| b.favorito_criar(&url, &titulo)).await
}

#[command]
pub async fn favorito_mudar<R: Runtime>(
    app: AppHandle<R>,
    id: i64,
    url: Option<String>,
    titulo: Option<String>,
) -> Resultado<Favorito> {
    na_funcao(&app, "favoritos", move |b| {
        b.favorito_mudar(id, url.as_deref(), titulo.as_deref())
    })
    .await
}

#[command]
pub async fn favorito_remover<R: Runtime>(app: AppHandle<R>, id: i64) -> Resultado<Vec<Favorito>> {
    no_banco(&app, move |b| b.favorito_remover(id)).await
}

/// Página local, de erro ou interna não entra, e isso não é falha de ninguém.
#[command]
pub async fn historico_registrar<R: Runtime>(
    app: AppHandle<R>,
    url: String,
    titulo: Option<String>,
    anonima: Option<bool>,
) -> Resultado<Nada> {
    if anonima == Some(true) {
        return Ok(Nada {});
    }
    na_funcao(&app, "historico", move |b| {
        match b.historico_registrar(&url, titulo.as_deref().unwrap_or_default()) {
            Err(ErroNucleo::EnderecoRecusado) => Ok(()),
            outro => outro,
        }
    })
    .await?;
    Ok(Nada {})
}

#[command]
pub async fn historico_listar<R: Runtime>(
    app: AppHandle<R>,
    busca: Option<String>,
    antes_de: Option<i64>,
    limite: Option<u32>,
) -> Resultado<Vec<Visita>> {
    na_funcao(&app, "historico", move |b| {
        b.historico(busca.as_deref(), antes_de, limite)
    })
    .await
}

#[command]
pub async fn historico_remover<R: Runtime>(app: AppHandle<R>, id: i64) -> Resultado<Nada> {
    no_banco(&app, move |b| b.historico_remover(id)).await?;
    Ok(Nada {})
}

#[command]
pub async fn historico_limpar<R: Runtime>(
    app: AppHandle<R>,
    desde: Option<i64>,
) -> Resultado<Nada> {
    no_banco(&app, move |b| b.historico_limpar(desde)).await?;
    Ok(Nada {})
}

/// Recebe o próprio evento `baixa`, com os campos soltos.
#[command]
#[allow(clippy::too_many_arguments)]
pub async fn baixas_registrar<R: Runtime>(
    app: AppHandle<R>,
    id: u32,
    nome: String,
    url: String,
    recebido: i64,
    total: i64,
    estado: EstadoDaBaixa,
    anonima: Option<bool>,
) -> Resultado<Nada> {
    if anonima == Some(true) {
        return Ok(Nada {});
    }
    let baixa = Baixa {
        id,
        nome,
        url,
        recebido,
        total,
        estado,
    };
    na_funcao(&app, "downloads", move |b| b.baixa_registrar(&baixa)).await?;
    Ok(Nada {})
}

#[command]
pub async fn baixas_listar<R: Runtime>(app: AppHandle<R>) -> Resultado<Vec<BaixaGuardada>> {
    na_funcao(&app, "downloads", |b| b.baixas()).await
}

#[command]
pub async fn baixa_esquecer<R: Runtime>(app: AppHandle<R>, id: u32) -> Resultado<Nada> {
    no_banco(&app, move |b| b.baixa_esquecer(id)).await?;
    Ok(Nada {})
}

/// Com `abas` desligada recusa, e as abas guardadas antes continuam lá para quando voltar.
#[command]
pub async fn abas_guardar<R: Runtime>(app: AppHandle<R>, abas: Vec<Aba>) -> Resultado<Vec<Aba>> {
    na_funcao(&app, "abas", move |b| b.abas_guardar(&abas)).await
}

#[command]
pub async fn abas_ler<R: Runtime>(app: AppHandle<R>) -> Resultado<Vec<Aba>> {
    na_funcao(&app, "abas", |b| b.abas()).await
}

const PLAYER: &str = "player_html";

#[command]
pub async fn html_escolher<R: Runtime>(app: AppHandle<R>) -> Resultado<Option<Recente>> {
    na_funcao(&app, PLAYER, |_| Ok(())).await?;
    let arquivo = app.state::<Paginas<R>>().escolher_arquivo().await?;
    abrir_arquivo(app, arquivo).await
}

/// Com o player desligado, o arquivo que chegou continua esperando.
#[command]
pub async fn html_pendente<R: Runtime>(app: AppHandle<R>) -> Resultado<Option<Recente>> {
    na_funcao(&app, PLAYER, |_| Ok(())).await?;
    let arquivo = app.state::<Paginas<R>>().arquivo_recebido().await?;
    abrir_arquivo(app, arquivo).await
}

async fn abrir_arquivo<R: Runtime>(
    app: AppHandle<R>,
    arquivo: Option<Arquivo>,
) -> Resultado<Option<Recente>> {
    let Some(arquivo) = arquivo else {
        return Ok(None);
    };
    let (mut recente, inicio) = fora(&app, move |e| e.importar(&arquivo)).await?;
    recente.aba = Some(abrir_aba(&app, recente.id.clone(), &inicio).await?);
    Ok(Some(recente))
}

async fn abrir_aba<R: Runtime>(app: &AppHandle<R>, id: String, inicio: &str) -> Resultado<u32> {
    let de = id.clone();
    let pasta = fora(app, move |e| e.acervo.pasta(&de)).await?;
    let paginas = app.state::<Paginas<R>>();
    let resposta = paginas.abrir_local(&id, &pasta, inicio).await?;
    resposta["aba"]
        .as_u64()
        .and_then(|aba| aba.try_into().ok())
        .ok_or_else(|| Erro::Paginas(ErroPaginas::Interno(format!("sem aba em {resposta}"))))
}

#[command]
pub async fn recentes_listar<R: Runtime>(app: AppHandle<R>) -> Resultado<Vec<Recente>> {
    na_funcao(&app, PLAYER, |b| b.recentes()).await
}

#[command]
pub async fn recente_abrir<R: Runtime>(app: AppHandle<R>, id: String) -> Resultado<Aberta> {
    let de = id.clone();
    let inicio = na_funcao(&app, PLAYER, move |b| b.recente_usar(&de)).await?;
    let aba = abrir_aba(&app, id, &inicio).await?;
    Ok(Aberta { aba })
}

#[command]
pub async fn recente_remover<R: Runtime>(app: AppHandle<R>, id: String) -> Resultado<Vec<Recente>> {
    fora(&app, move |e| {
        e.acervo.remover(&id)?;
        e.com_banco(|b| b.recente_remover(&id))
    })
    .await
}

const EFEITOS: &str = "efeitos_sonoros";

/// `null` se a pessoa desistir de escolher.
#[command]
pub async fn som_escolher<R: Runtime>(app: AppHandle<R>, tipo: Tipo) -> Resultado<Option<Som>> {
    na_funcao(&app, EFEITOS, |_| Ok(())).await?;
    let Some(arquivo) = app.state::<Paginas<R>>().escolher_som().await? else {
        return Ok(None);
    };
    let som = fora(&app, move |e| e.trocar_som(tipo, &arquivo)).await?;
    Ok(Some(som))
}

/// Só os bytes, que a interface recebe como `ArrayBuffer`. O arquivo não ganha endereço nenhum: site não
/// tem o que pedir.
#[command]
pub async fn som_ler<R: Runtime>(app: AppHandle<R>, tipo: Tipo) -> Resultado<Response> {
    na_funcao(&app, EFEITOS, |_| Ok(())).await?;
    fora(&app, move |e| e.sons.ler(tipo))
        .await
        .map(Response::new)
}

#[command]
pub async fn sons_listar<R: Runtime>(app: AppHandle<R>) -> Resultado<Vec<Som>> {
    na_funcao(&app, EFEITOS, |_| Ok(())).await?;
    fora(&app, |e| Ok(e.sons.listar())).await
}

/// `recusado`: a interface não aceitou o que acabou de entrar, e o de antes volta.
#[command]
pub async fn som_remover<R: Runtime>(
    app: AppHandle<R>,
    tipo: Tipo,
    recusado: Option<bool>,
) -> Resultado<Vec<Som>> {
    fora(&app, move |e| e.sons.remover(tipo, recusado == Some(true))).await
}

#[command]
pub async fn avisos_ler<R: Runtime>(app: AppHandle<R>) -> Resultado<Vec<&'static str>> {
    fora(&app, |e| e.avisos()).await
}
