# Amostra do Liquid Glass

Só mostra o estilo. Não é o navegador, e nada daqui entra no aplicativo.

Para gerar de novo, com Node 22 ou mais novo:

    npm install
    npm run build        # sai em dist/index.html, um arquivo só

- `src/components/liquid-glass/`: componentes de https://github.com/bilalgursen/liquid-glass (versão `38ed8b9`), copiados sem alteração. Licença MIT na mesma pasta. Não edite.
- `src/vidro.tsx` e `src/simples.tsx`: as mesmas peças, com e sem vidro. A tela usa um conjunto inteiro por vez.
- `src/regente.ts`: a tela abre na versão simples, e o vidro entra depois, já pronto e com tudo parado. Também decide a volta.
- `src/motor.ts`: compila o vidro em segundo plano, antes de o componente pedir. Depende de como a versão `38ed8b9` cria o motor: ao atualizar os componentes, confira.
- `src/poupar.ts`: corta o gasto do vidro enquanto ele se mexe, sem mudar o kit: uma medida de posição por quadro, menos pontos em movimento, e o fim do balanço que ninguém vê. Também depende da versão `38ed8b9`.
- O ensaio, em `src/regente.ts`: antes de o vidro aparecer, o menu e os ajustes abrem e fecham uma vez escondidos. O primeiro toque deixa de pagar a preparação.
- `src/medidas.ts`: mede os quadros das animações. Depois de duas ruins, baixa a nitidez do vidro em movimento; se continuar ruim, troca para a versão simples. É o texto de "Copiar medidas". Nada é enviado.
- `src/voltar.ts`: o botão Voltar do Android, com o histórico do navegador.
- `src/rabo.ts`: o desenho dos anéis. `src/estilo.css`: cores e movimento.
- `src/licencas/`: licenças da fonte Onest, do UI SDK e do React.

Para a Fase 2: enquanto o vidro é preparado, a pessoa vê a versão simples e pode achar que o vidro sumiu. A abertura do aplicativo precisa resolver isso.
