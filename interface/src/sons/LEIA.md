# Sons

Efeitos curtos que acompanham as animações. São feitos com contas na hora: não há arquivo de áudio, nem som de outro produto. O código só chega quando a função `efeitos_sonoros` liga.

## A ideia de cada conjunto

| Estilo | Ideia | Como se reconhece |
|---|---|---|
| `vidro` | uma gota em uma taça | tons redondos que escorregam, com um brilho desafinado. No tema, um tom desce enquanto o outro sobe, como o sol e a lua |
| `console` | um chip de videogame antigo | notas quadradas, em degraus, cortadas de uma vez. Nunca escorregam |
| `pontos` | um painel de pontos que acende | toques secos de poucos milésimos. O desenho está no ritmo: um ponto no botão, dois na chave, três na aba, uma onda no tema |
| `estudio` | uma mesa de som | madeira, feltro e um controle que desliza. Sem melodia |

Em todos, abrir sobe e fechar desce. O que se desfaz, como o menu que fecha e a chave que desliga, é o mesmo som três semitons abaixo.

## Onde está cada coisa

| Arquivo | O que faz |
|---|---|
| `index.ts` | o que o app usa: `comecar`, `tocar`, `ouvir`, `trocarSom`, `TIPOS` |
| `conjuntos.ts` | as notas de cada som |
| `sintese.ts` | transforma notas em onda e acerta o volume |
| `mesa.ts` | o áudio e as regras: quando toca, quando descarta, quando descansa |
| `gestos.ts` | o que no app faz som. Nenhuma tela precisa chamar `tocar` |
| `arquivo.ts` | confere e abre um MP3: até 1 MB e 5 segundos |
| `meus.ts` | os MP3 da pessoa: traz do Rust ao ligar, troca, recusa com o motivo e volta ao original |

A tela é `telas/Sons.tsx`. Ela só conhece `meus.ts`: os sons chegam por `import()`, na hora de ouvir.

## Regras

- O som toca na hora ou não toca. Com o áudio ainda acordando, é descartado.
- Um clique faz um som só, o que mais importa: aba, tema, chave, menu e, por último, botão.
- Um som de cada tipo por vez, quatro no total, e 80 ms entre dois iguais. Toques seguidos soam cada vez mais baixo.
- No silencioso e com volume 0, nada toca, nem a prévia.
- Tema que muda sozinho, pelo horário ou pelo aparelho, não faz som.
- Depois de 15 segundos sem uso, o áudio descansa. Ele acorda quando o dedo encosta, antes do clique.

## Criar outro conjunto

1. Em `conjuntos.ts`, acrescente o estilo com um `timbre` e os seis sons. O TypeScript cobra o que faltar.
2. O `timbre` diz do que a nota é feita: quantas vezes o tom, com que força, e quanto da queda. Só `[1, 1, 1]` é um assobio puro.
3. Cada nota tem `tom` em hertz e `queda` em segundos. Dois tons fazem a nota escorregar, `sopro` troca o tom por ar, e `corta` solta a nota de uma vez.
4. Fique acima de uns 300 Hz: o alto-falante do celular não toca o que é mais grave.
5. Não acerte volume à mão. Todo som sai com o mesmo volume percebido, sem estourar e sem estalo nas pontas.
6. Rode `node ferramentas/sons/medir.mjs`. Ele falha se o som for comprido, estalar, sair do volume dos outros ou parecer demais com outro estilo.
7. Rode `node ferramentas/sons/gravar.mjs <pasta>` e ouça os WAV.
