use crate::{Erro, Guarda, Paginas, Resultado, endereco};
use serde_json::{Value, json};
use tauri::{
    AppHandle, Manager, Runtime,
    async_runtime::{self, spawn_blocking},
    command,
    ipc::Channel,
};

/// O Tauri só descobre o tipo do app se o comando receber o `AppHandle`.
async fn mandar<R: Runtime>(app: AppHandle<R>, comando: &str, dados: Value) -> Resultado<Value> {
    app.state::<Paginas<R>>().executar(comando, dados).await
}

/// A tela já esconde o que está desligado; esta é a garantia. O app consulta o banco dele,
/// então a pergunta sai da linha principal.
async fn exigir<R: Runtime>(app: &AppHandle<R>, funcao: &'static str) -> Resultado<()> {
    let Some(guarda) = app.try_state::<Guarda<R>>().map(|g| g.0) else {
        return Ok(());
    };
    let app = app.clone();
    spawn_blocking(move || guarda(&app, funcao))
        .await
        .map_err(|e| Erro::Interno(e.to_string()))?
        .then_some(())
        .ok_or(Erro::FuncaoDesligada)
}

/// A interface passa um canal e recebe por ele o que muda: margens, páginas, voltar.
#[command]
pub async fn ouvir<R: Runtime>(app: AppHandle<R>, canal: Channel<Value>) -> Resultado<Value> {
    let resposta = app.state::<Paginas<R>>().ouvir(canal).await?;
    // A pergunta passa pelo banco, e a interface não espera por ela para aparecer.
    async_runtime::spawn(async move { conferir_escutas(&app).await });
    Ok(resposta)
}

/// Liga a escuta da rolagem e a do modo silencioso só com a função que usa cada uma. O app chama de novo
/// quando a pessoa muda as funções.
pub async fn conferir_escutas<R: Runtime>(app: &AppHandle<R>) {
    let escutas = json!({
        "rolagem": exigir(app, "barra_some").await.is_ok(),
        "silencioso": exigir(app, "efeitos_sonoros").await.is_ok(),
    });
    // Sem a escuta, só falta o efeito: a barra fica parada.
    let _ = mandar(app.clone(), "escutar", escutas).await;
}

#[command]
pub async fn abrir<R: Runtime>(
    app: AppHandle<R>,
    url: String,
    anonima: Option<bool>,
    fundo: Option<bool>,
) -> Resultado<Value> {
    let url = endereco::conferir(&url)?;
    let anonima = anonima.unwrap_or(false);
    if anonima {
        exigir(&app, "anonima").await?;
    }
    let dados = json!({
        "url": url.as_str(),
        "anonima": anonima,
        "fundo": fundo.unwrap_or(false),
    });
    mandar(app, "abrir", dados).await
}

#[command]
pub async fn trocar<R: Runtime>(app: AppHandle<R>, aba: u32) -> Resultado<Value> {
    mandar(app, "trocar", json!({ "aba": aba })).await
}

#[command]
pub async fn fechar<R: Runtime>(app: AppHandle<R>, aba: u32) -> Resultado<Value> {
    mandar(app, "fechar", json!({ "aba": aba })).await
}

#[command]
pub async fn navegar<R: Runtime>(app: AppHandle<R>, aba: u32, url: String) -> Resultado<Value> {
    let url = endereco::conferir(&url)?;
    mandar(app, "navegar", json!({ "aba": aba, "url": url.as_str() })).await
}

#[command]
pub async fn voltar<R: Runtime>(app: AppHandle<R>, aba: u32) -> Resultado<Value> {
    mandar(app, "voltar", json!({ "aba": aba })).await
}

#[command]
pub async fn avancar<R: Runtime>(app: AppHandle<R>, aba: u32) -> Resultado<Value> {
    mandar(app, "avancar", json!({ "aba": aba })).await
}

#[command]
pub async fn parar<R: Runtime>(app: AppHandle<R>, aba: u32) -> Resultado<Value> {
    mandar(app, "parar", json!({ "aba": aba })).await
}

/// Solta a memória da aba. `trocar` traz de volta endereço, histórico e rolagem.
#[command]
pub async fn suspender<R: Runtime>(app: AppHandle<R>, aba: u32) -> Resultado<Value> {
    exigir(&app, "suspender_abas").await?;
    mandar(app, "suspender", json!({ "aba": aba })).await
}

/// Imagem da página, para a animação da aba.
#[command]
pub async fn foto<R: Runtime>(app: AppHandle<R>, aba: u32, largura: u32) -> Resultado<Value> {
    let largura = largura.clamp(64, 2048);
    mandar(app, "foto", json!({ "aba": aba, "largura": largura })).await
}

/// Resposta da pessoa a um evento `pedido`: aviso do site, permissão ou link externo.
#[command]
pub async fn responder<R: Runtime>(
    app: AppHandle<R>,
    pedido: u32,
    sim: bool,
    texto: Option<String>,
) -> Resultado<Value> {
    let dados = json!({ "pedido": pedido, "sim": sim, "texto": texto });
    mandar(app, "responder", dados).await
}

#[command]
pub async fn baixa_cancelar<R: Runtime>(app: AppHandle<R>, id: u32) -> Resultado<Value> {
    mandar(app, "baixaCancelar", json!({ "id": id })).await
}

/// Abre o arquivo pronto no programa do sistema.
#[command]
pub async fn baixa_abrir<R: Runtime>(app: AppHandle<R>, id: u32) -> Resultado<Value> {
    mandar(app, "baixaAbrir", json!({ "id": id })).await
}

/// Abre a página do WebView na loja, para quem tem motor antigo.
#[command]
pub async fn motor_atualizar<R: Runtime>(app: AppHandle<R>) -> Resultado<Value> {
    mandar(app, "motorAtualizar", json!({})).await
}

/// Só a interface sabe a cor atrás do relógio. Com fundo escuro, os ícones do sistema ficam claros.
#[command]
pub async fn barra_do_sistema<R: Runtime>(app: AppHandle<R>, escura: bool) -> Resultado<Value> {
    mandar(app, "barraDoSistema", json!({ "escura": escura })).await
}

/// O tema que os sites veem em `prefers-color-scheme`. Sem `escuro`, seguem o aparelho.
#[command]
pub async fn tema<R: Runtime>(app: AppHandle<R>, escuro: Option<bool>) -> Resultado<Value> {
    mandar(app, "tema", json!({ "escuro": escuro })).await
}

/// A página anônima o plugin já esconde dos apps recentes. A grade e o início anônimos, só a interface vê.
#[command]
pub async fn esconder_miniatura<R: Runtime>(app: AppHandle<R>, sim: bool) -> Resultado<Value> {
    mandar(app, "esconderMiniatura", json!({ "sim": sim })).await
}

#[command]
pub async fn recarregar<R: Runtime>(app: AppHandle<R>, aba: u32) -> Resultado<Value> {
    mandar(app, "recarregar", json!({ "aba": aba })).await
}

/// Altura das barras, em pixels da interface. O site ocupa o que sobra.
#[command]
pub async fn layout<R: Runtime>(app: AppHandle<R>, cima: f64, baixo: f64) -> Resultado<Value> {
    mandar(app, "layout", json!({ "cima": cima, "baixo": baixo })).await
}

/// Onde o toque é da interface. Fora daqui, é do site.
#[command]
pub async fn areas<R: Runtime>(
    app: AppHandle<R>,
    modo: String,
    retangulos: Vec<[f64; 4]>,
) -> Resultado<Value> {
    mandar(
        app,
        "areas",
        json!({ "modo": modo, "retangulos": retangulos }),
    )
    .await
}

#[command]
pub async fn margens<R: Runtime>(app: AppHandle<R>) -> Resultado<Value> {
    mandar(app, "margens", json!({})).await
}

#[command]
pub async fn informacoes<R: Runtime>(app: AppHandle<R>) -> Resultado<Value> {
    mandar(app, "informacoes", json!({})).await
}

#[command]
pub async fn memoria<R: Runtime>(app: AppHandle<R>) -> Resultado<Value> {
    mandar(app, "memoria", json!({})).await
}

#[command]
pub async fn quadros_iniciar<R: Runtime>(app: AppHandle<R>) -> Resultado<Value> {
    mandar(app, "quadrosIniciar", json!({})).await
}

#[command]
pub async fn quadros_parar<R: Runtime>(app: AppHandle<R>) -> Resultado<Value> {
    mandar(app, "quadrosParar", json!({})).await
}

/// Apaga cookies e dados de todos os sites.
#[command]
pub async fn limpar_dados<R: Runtime>(app: AppHandle<R>) -> Resultado<Value> {
    mandar(app, "limparDados", json!({})).await
}

#[command]
pub async fn sair<R: Runtime>(app: AppHandle<R>) -> Resultado<Value> {
    mandar(app, "sair", json!({})).await
}

/// Só no computador, onde o site fica sempre por cima da interface.
/// `tecnica`: `transparente` (WebView do tamanho do menu) ou `foto`.
#[command]
pub async fn menu_abrir<R: Runtime>(
    app: AppHandle<R>,
    tecnica: String,
    retangulo: [f64; 4],
) -> Resultado<Value> {
    mandar(
        app,
        "menuAbrir",
        json!({ "tecnica": tecnica, "retangulo": retangulo }),
    )
    .await
}

#[command]
pub async fn menu_fechar<R: Runtime>(app: AppHandle<R>) -> Resultado<Value> {
    mandar(app, "menuFechar", json!({})).await
}

#[cfg(feature = "prova")]
#[command]
pub async fn avaliar<R: Runtime>(app: AppHandle<R>, aba: u32, js: String) -> Resultado<Value> {
    mandar(app, "avaliar", json!({ "aba": aba, "js": js })).await
}

#[cfg(feature = "prova")]
#[command]
pub async fn tocar<R: Runtime>(app: AppHandle<R>, x: f64, y: f64) -> Resultado<Value> {
    mandar(app, "tocar", json!({ "x": x, "y": y })).await
}

#[cfg(feature = "prova")]
#[command]
pub async fn girar<R: Runtime>(app: AppHandle<R>, paisagem: Option<bool>) -> Resultado<Value> {
    mandar(app, "girar", json!({ "paisagem": paisagem })).await
}

#[cfg(feature = "prova")]
#[command]
pub async fn derrubar<R: Runtime>(app: AppHandle<R>, aba: u32) -> Resultado<Value> {
    mandar(app, "derrubar", json!({ "aba": aba })).await
}

#[cfg(feature = "prova")]
#[command]
pub async fn registrar<R: Runtime>(app: AppHandle<R>, texto: String) -> Resultado<Value> {
    mandar(app, "registrar", json!({ "texto": texto })).await
}
