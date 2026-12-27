# Vidro

O Liquid Glass do estilo Vidro. Entra só na tela inicial: barras, menu e painel de Ajustes. Sobre um site, na aba anônima, no modo player e nos outros estilos, vale a versão simples.

## O que há aqui

| Arquivo | O que faz |
|---|---|
| `components/liquid-glass/` | os componentes do Liquid Glass UI, iguais aos de `amostras/liquid-glass/`. Não mexa: um teste compara os arquivos |
| `licencas/` | a licença do UI SDK, que os componentes usam. A deles está em `components/liquid-glass/LICENSE` |
| `encaixe.tsx`, `decidir.ts` | se o vidro vale e onde ele entra. São a única parte que vai no começo do app |
| `regente.ts` | quando o vidro entra e sai |
| `motor.ts` | prepara a placa de vídeo sem travar a tela e devolve tudo na saída |
| `poupar.ts`, `ritmo.ts` | gastam menos enquanto o vidro se mexe |
| `medir.ts` | mede o menu e avisa se travar |
| `vidro.tsx`, `simbolo.tsx`, `vidro.css` | as peças que as telas usam |
| `prova.html`, `prova.tsx` | página de prova, só no simulador |

## Como uma tela usa

- `<ConjuntoDeVidro>` envolve a versão de vidro das barras. Dentro dele, `usePecas()` devolve as peças; fora, `null`, e a tela desenha a versão simples.
- `useVidroAVista()` diz se quem aparece é o vidro. Com ele, a versão simples não é desenhada: as duas nunca aparecem juntas.
- `usePainelDeVidro(quer)` devolve as peças para um painel sobre a tela inicial.
- `vidroLigado` tem `ligado`, `motivo` e `pode`. A chave do menu lê `ligado` e só aparece com `pode`.
- O que fica por cima da tela inicial e não faz parte das faixas leva `data-glass-skip`. Sem isso, sai na foto que o vidro tira do fundo.
- Mudou algo que mexe nas faixas? Ponha em `retrato()`, no `regente.ts`, para o vidro refazer a foto na volta de um site.

## Quando vale a versão simples

Nesta ordem: outro estilo; animações reduzidas ou desligadas, no app ou no aparelho; cores próprias do aparelho; sem WebGL 2; escolha da pessoa. Só no automático: aparelho que pede mais contraste ou menos transparência, vidro que travou antes, e placa de vídeo simulada pelo processador.

O app mede cada abertura e fechamento do menu. Duas vezes ruim, o vidro perde nitidez enquanto se mexe. Se nem assim melhorar, a tela inteira passa para a versão simples, com um aviso, e isso fica lembrado em `localStorage['vidro']`. Quem religa pela chave fica com o vidro, e o app não troca de novo.

## Memória e bateria

Parado, o vidro não pede quadro nenhum. Com um site aberto ele dorme: não ouve toques, não desenha e guarda perto de 7 MB (por conta, em tela de 412 x 915 com densidade 2,625). Na tela inicial são perto de 20, e com Ajustes aberto, 39. Ao trocar de estilo, sai tudo. Só ficam cinco ouvidos do UI SDK, que anotam se o último toque foi de dedo ou de tecla.

## Contraste medido

O pior ponto do vidro atrás de cada texto e ícone, na tela, com a barra nas três posições, deitado e em tela larga.

| Tema | Texto | Convite do campo | Ícones | Botão sem uso |
|---|---|---|---|---|
| Claro | 7,46 | 5,07 | 5,84 | 3,66 |
| Escuro | 7,34 | 5,76 | 5,50 | 3,70 |

## Testar

- `npm run dev` e abra `/src/vidro/prova.html?vidro=ligado&tema=escuro`. A caixa mostra o que o app decidiu, o tempo de preparo e a nitidez em uso.
- Sem placa de vídeo, `vidro=auto` fica na versão simples. Com `ligado`, o vidro aparece depois de uns 15 segundos.
- No celular, veja: quanto o vidro demora a aparecer, se o menu e o painel correm lisos e se a versão simples entra sozinha em um aparelho fraco.
