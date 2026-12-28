//! O que o app guarda: o banco, a pasta dos arquivos HTML e a dos sons. Só se usa fora da linha principal.

use qoto_nucleo::{
    Erro, Resultado,
    banco::{Banco, Recente},
    html::{Acervo, Limites},
    sons::{Som, Sons, Tipo},
};
use std::{
    fs, mem,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, OnceLock, PoisonError},
};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_paginas::Arquivo;

pub type Vaga = OnceLock<Estado>;

pub struct Estado {
    arquivo: PathBuf,
    /// Abre no primeiro uso. Se falhar, o próximo comando tenta de novo.
    banco: Mutex<Option<Banco>>,
    pub acervo: Acervo,
    pub sons: Sons,
    avisos: Mutex<Vec<&'static str>>,
    /// Onde o plugin deixa as cópias. Fora daqui, o arquivo é da pessoa e não se apaga.
    copias: [PathBuf; 2],
}

impl Estado {
    pub fn de<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<&Self> {
        let vaga = app.state::<Vaga>().inner();
        if let Some(estado) = vaga.get() {
            return Ok(estado);
        }
        let pasta = app.path().app_local_data_dir()?;
        let copias = app.path().app_cache_dir()?;
        Ok(vaga.get_or_init(|| Self::novo(&pasta, copias)))
    }

    fn novo(pasta: &Path, copias: PathBuf) -> Self {
        Self {
            arquivo: pasta.join("dados").join("qoto.db"),
            banco: Mutex::new(None),
            acervo: Acervo::novo(pasta.join("html"), Limites::default()),
            sons: Sons::novo(pasta.join("sons")),
            avisos: Mutex::default(),
            copias: [pasta.to_owned(), copias],
        }
    }

    pub fn com_banco<T>(&self, tarefa: impl FnOnce(&mut Banco) -> Resultado<T>) -> Resultado<T> {
        let mut guarda = travar(&self.banco);
        let banco = match &mut *guarda {
            Some(banco) => banco,
            vazio => {
                let (banco, refeito) = Banco::abrir(&self.arquivo)?;
                if refeito {
                    travar(&self.avisos).push("banco_refeito");
                }
                vazio.insert(banco)
            }
        };
        let resultado = tarefa(banco);
        // Estragou durante o uso: o próximo comando abre de novo, e aí troca o arquivo.
        if matches!(resultado, Err(Erro::BancoEstragado(_))) {
            *guarda = None;
        }
        resultado
    }

    /// Recusa se a função estiver desligada. A tela já esconde; esta é a garantia.
    pub fn com_funcao<T>(
        &self,
        funcao: &str,
        tarefa: impl FnOnce(&mut Banco) -> Resultado<T>,
    ) -> Resultado<T> {
        self.com_banco(|b| {
            b.escolhas()?.exigir(funcao)?;
            tarefa(b)
        })
    }

    /// Cada aviso sai uma vez só.
    pub fn avisos(&self) -> Resultado<Vec<&'static str>> {
        self.com_banco(|_| Ok(()))?;
        Ok(mem::take(&mut travar(&self.avisos)))
    }

    /// Guarda o arquivo no app e na lista de recentes. Devolve também a página inicial.
    pub fn importar(&self, arquivo: &Arquivo) -> Resultado<(Recente, String)> {
        let importado = self.acervo.importar(&arquivo.caminho, &arquivo.nome);
        self.apagar_copia(&arquivo.caminho);
        let importado = importado?;
        let recente = self
            .com_banco(|b| b.recente_guardar(&importado, &arquivo.nome))
            .inspect_err(|_| {
                // Fora da lista, a pasta só ocuparia espaço.
                let _ = self.acervo.remover(&importado.id);
            })?;
        Ok((recente, importado.inicio))
    }

    /// O MP3 da pessoa toma o lugar de um som do app.
    pub fn trocar_som(&self, tipo: Tipo, arquivo: &Arquivo) -> Resultado<Som> {
        let som = self.sons.guardar(tipo, &arquivo.caminho, &arquivo.nome);
        self.apagar_copia(&arquivo.caminho);
        som
    }

    fn apagar_copia(&self, caminho: &Path) {
        let Ok(real) = caminho.canonicalize() else {
            return;
        };
        let do_app = self
            .copias
            .iter()
            .filter_map(|p| p.canonicalize().ok())
            .any(|p| real.starts_with(p));
        if do_app {
            let _ = fs::remove_file(real);
        }
    }
}

fn travar<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}
