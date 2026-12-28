use crate::{Erro, Locais, Resultado};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use tauri::{
    AppHandle, Runtime,
    ipc::Channel,
    plugin::{PluginApi, PluginHandle},
};

pub struct Paginas<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> Paginas<R> {
    pub fn novo<C: DeserializeOwned>(
        _app: &AppHandle<R>,
        api: PluginApi<R, C>,
        _locais: Locais,
    ) -> Resultado<Self> {
        api.register_android_plugin("dev.paginas", "PaginasPlugin")
            .map(Self)
            .map_err(|e| Erro::Interno(e.to_string()))
    }

    pub async fn ouvir(&self, canal: Channel<Value>) -> Resultado<Value> {
        self.executar("ouvir", json!({ "canal": canal })).await
    }

    pub async fn executar(&self, comando: &str, dados: Value) -> Resultado<Value> {
        self.0
            .run_mobile_plugin_async(comando, dados)
            .await
            .map_err(|e| Erro::do_codigo(&e.to_string()))
    }
}
