// As cores dos quatro estilos, para os desenhos de `DesenhoDoEstilo.tsx`. Quem manda é `estilos/`.

import type { Estilo } from '../ponte/tipos'

export type Cores = Record<'fundo' | 'superficie' | 'campo' | 'texto' | 'contorno' | 'destaque' | 'palha' | 'ruivo' | 'cafe' | 'creme' | 'anel', string>

/** O CSS só tem à mão as cores do estilo em uso. Estas são cópias, e `cores-dos-estilos.test.ts` confere cada uma. */
export const CORES: Record<Estilo, { claro: Cores; escuro: Cores }> = {
  vidro: {
    claro: { fundo: '#ffe8c4', superficie: '#fff7ea', campo: '#eee5d9', texto: '#2b130b', contorno: '#2b130b2e', destaque: '#ad4118', palha: '#f7c35c', ruivo: '#e8743b', cafe: '#4a2115', creme: '#ffe8c4', anel: '#d9571f' },
    escuro: { fundo: '#54291a', superficie: '#2c1912', campo: '#433028', texto: '#ffeed6', contorno: '#ffeed633', destaque: '#f08b4e', palha: '#8a5a12', ruivo: '#98401a', cafe: '#22100a', creme: '#54291a', anel: '#ff9d5c' },
  },
  console: {
    claro: { fundo: '#e6e4da', superficie: '#f4f2ea', campo: '#dcdacd', texto: '#111310', contorno: '#111310', destaque: '#bef23c', palha: '#bef23c', ruivo: '#7da31f', cafe: '#111310', creme: '#e6e4da', anel: '#648711' },
    escuro: { fundo: '#111310', superficie: '#1c1f1a', campo: '#2b2f28', texto: '#e6e4da', contorno: '#555a4d', destaque: '#bef23c', palha: '#5f8116', ruivo: '#37470f', cafe: '#0a0b09', creme: '#111310', anel: '#bef23c' },
  },
  pontos: {
    claro: { fundo: '#efefef', superficie: '#ffffff', campo: '#e8e8e8', texto: '#0a0a0a', contorno: '#0a0a0a40', destaque: '#0a0a0a', palha: '#cfcfcf', ruivo: '#0a0a0a', cafe: '#0a0a0a', creme: '#efefef', anel: '#b4102a' },
    escuro: { fundo: '#000000', superficie: '#121212', campo: '#242424', texto: '#f5f5f5', contorno: '#ffffff4d', destaque: '#ffffff', palha: '#2e2e2e', ruivo: '#f5f5f5', cafe: '#f5f5f5', creme: '#000000', anel: '#ff4a55' },
  },
  estudio: {
    claro: { fundo: '#e5e5e5', superficie: '#fbfbfb', campo: '#e8e8e8', texto: '#191919', contorno: '#c4c4c4', destaque: '#191919', palha: '#bdbdbd', ruivo: '#c6c6c6', cafe: '#6f6f6f', creme: '#e5e5e5', anel: '#b8532a' },
    escuro: { fundo: '#191919', superficie: '#212121', campo: '#2d2d2d', texto: '#ededed', contorno: '#3e3e3e', destaque: '#ededed', palha: '#3a3a3a', ruivo: '#363636', cafe: '#8a8a8a', creme: '#191919', anel: '#e8875a' },
  },
}
