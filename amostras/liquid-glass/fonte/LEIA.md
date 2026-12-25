# Amostra do Liquid Glass

Só mostra o estilo. Não é o navegador, e nada daqui entra no aplicativo.

Para gerar de novo, com Node 22 ou mais novo:

    npm install
    npm run build        # sai em dist/index.html, um arquivo só

- `src/components/liquid-glass/`: componentes de https://github.com/bilalgursen/liquid-glass (versão `38ed8b9`), copiados sem alteração. Licença MIT na mesma pasta. Não edite.
- `src/vidro.tsx` e `src/simples.tsx`: as mesmas peças, com e sem vidro. A tela usa um conjunto inteiro por vez.
- `src/voltar.ts`: o botão Voltar do Android, com o histórico do navegador.
- `src/rabo.ts`: o desenho dos anéis. `src/estilo.css`: cores e movimento.
- `src/licencas/`: licenças da fonte Onest, do UI SDK e do React.
