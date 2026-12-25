//! Linux e macOS: compila, mas ainda não abre sites. O Linux entra na Fase 1.

use crate::{Erro, Locais, Resultado};
use serde::de::DeserializeOwned;
use serde_json::Value;
use std::marker::PhantomData;
use tauri::{AppHandle, Runtime, ipc::Channel, plugin::PluginApi};

pub struct Paginas<R: Runtime>(PhantomData<fn() -> R>);

impl<R: Runtime> Paginas<R> {
    pub fn novo<C: DeserializeOwned>(
        _app: &AppHandle<R>,
        _api: PluginApi<R, C>,
        _locais: Locais,
    ) -> Resultado<Self> {
        Ok(Self(PhantomData))
    }

    pub async fn ouvir(&self, _canal: Channel<Value>) -> Resultado<Value> {
        Err(Erro::SemSuporte)
    }

    pub async fn executar(&self, _comando: &str, _dados: Value) -> Resultado<Value> {
        Err(Erro::SemSuporte)
    }
}
