//! Texto que vem de site ou de arquivo: é dado, nunca comando, e tem tamanho limitado.

/// Títulos e nomes, em letras.
pub const MAX_TITULO: usize = 512;

/// Marcas invisíveis que invertem a leitura e fazem `fotoexe.jpg` parecer outra coisa.
pub fn inverte_leitura(c: char) -> bool {
    matches!(c, '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}')
}

/// Uma linha só, sem controles nem marcas de inversão, com até `max` letras.
pub fn limpar(texto: &str, max: usize) -> String {
    let limpo: String = texto
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .filter(|c| !inverte_leitura(*c))
        .take(max)
        .collect();
    limpo.trim().to_owned()
}

/// Forma usada na busca: minúsculas e sem acento, para "acao" achar "Ação".
/// O SQLite só faz isso com letras sem acento, e deixaria o russo de fora.
pub fn dobrar(texto: &str) -> String {
    texto
        .chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' | 'å' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            'ÿ' => 'y',
            'ё' => 'е',
            c => c,
        })
        .collect()
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn limpa_controles_inversao_e_tamanho() {
        assert_eq!(limpar("  a\nb\u{0}c ", 10), "a b c");
        assert_eq!(limpar("foto\u{202E}gpj.exe", 50), "fotogpj.exe");
        assert_eq!(limpar("ação e reação", 4), "ação");
    }

    #[test]
    fn dobra_acento_e_cirilico() {
        assert_eq!(dobrar("AÇÃO Über Niño"), "acao uber nino");
        assert_eq!(dobrar("НОВОСТИ Ёлка"), "новости елка");
    }
}
