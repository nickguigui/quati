# Como criar e guardar a chave definitiva, só pelo celular

**Quando fazer:** depois do ok da Fase 0 e antes da Fase 1. Leva uns 15 minutos.

A chave prova que uma atualização veio de você. Quem a tiver pode publicar uma atualização falsa. Se ela se perder, o app nunca mais atualiza: só desinstalando.

**Regras:** a chave e a senha nunca vão para o código, para a conversa com o Claude ou para uma captura de tela. Só você as vê.

## 1. Prepare o Termux

1. No navegador do celular, abra <https://f-droid.org/packages/com.termux/>, baixe o APK da versão sugerida e instale. A versão da Play Store é outra; não use.
2. Abra o Termux, cole a linha abaixo e aperte Enter. Se ele perguntar algo, aperte Enter de novo.

```
pkg update -y && pkg install -y openssl-tool curl
```

## 2. Prepare o GitHub

1. No navegador, entre na sua conta e abra <https://github.com/nickguigui/quati/settings/environments/new>.
2. Em **Name**, escreva `publicar` e toque em **Configure environment**.
3. Marque **Required reviewers**, escolha o seu usuário e toque em **Save protection rules**. Assim, nada é assinado sem você aprovar com um toque.
4. Se houver a opção **Allow administrators to bypass configured protection rules**, desmarque. Salve de novo.
5. Em **Deployment branches and tags**, escolha **Selected branches and tags**, toque em **Add deployment branch or tag rule**, escreva `main` e confirme. Assim, só o código da `main` chega perto da chave.
6. Proteja a `main`, porque quem muda a `main` muda também o roteiro que usa a chave. Em outra aba do navegador, abra <https://github.com/nickguigui/quati/settings/rules>, toque em **New ruleset** e **New branch ruleset**. Em **Ruleset Name**, escreva `main`. Mude **Enforcement status** para **Active**. Em **Target branches**, adicione pelo nome (**Include by pattern**) a branch `main`. Marque **Require a pull request before merging**, deixe **Block force pushes** marcado e toque em **Create**.
7. Volte à página do ambiente. Em **Environment secrets**, toque em **Add environment secret**. Em **Name**, escreva `CHAVE_ANDROID`. Deixe **Value** vazio e a página aberta.

## 3. Crie a chave

1. Pense em uma senha com 16 letras ou números, ou mais. Anote no seu gerenciador de senhas ou em papel.
2. Volte ao Termux, cole a linha abaixo e aperte Enter.

```
curl -fsSL -o criar-chave.sh https://raw.githubusercontent.com/nickguigui/quati/72252f9ba9dc2ef872dbb62b5a920d13753e587a/ferramentas/criar-chave.sh && echo "0f0bfd3584a5f33b2ca144b3d77c0bdc70b63fea2c46d4c5d6bffc3c9b57d1cf  criar-chave.sh" | sha256sum -c && bash criar-chave.sh
```

   Primeiro aparece `criar-chave.sh: OK`. Isso confirma que o roteiro é a versão revisada. Se aparecer `FAILED`, pare e me avise.

3. Digite a senha duas vezes. Ela não aparece na tela; é normal.
4. Quando aparecer **"A chave está copiada"**, volte ao GitHub, toque em **Value**, cole e toque em **Add secret**.
5. Volte ao Termux e aperte Enter. Ele limpa a área de transferência.

## 4. Guarde a cópia

1. O Termux abre o menu de compartilhar. Escolha o **Google Drive** e salve `navegador.p12`. O arquivo é protegido pela senha.
2. Confira no Drive se ele está lá e aperte Enter no Termux.
3. Guarde a senha em outro lugar, nunca junto do arquivo.

## 5. Guarde a senha no GitHub

1. Na mesma página, toque em **Add environment secret** de novo.
2. Em **Name**, escreva `SENHA_CHAVE_ANDROID`. Em **Value**, digite a senha. Toque em **Add secret**.

## 6. Limpe os rastros

1. Se o seu teclado guarda o histórico do que você copia, abra a área de transferência dele e apague tudo.
2. Só depois de conferir a cópia no Drive, apague a do Termux:

```
rm -rf ~/chave-navegador
```

## 7. Me avise

Cole na conversa **só a impressão digital**, a linha com letras, números e dois-pontos que aparece no fim. Ela é pública. Com ela, eu confiro se o APK foi assinado com a sua chave, sem nunca ver a chave.

## Depois, em cada versão nova

O GitHub vai pedir a sua aprovação antes de assinar. Só aprove se você pediu uma versão nova naquele dia. Se o pedido aparecer sem você esperar, recuse e me avise.

## Se algo der errado

| Problema | O que fazer |
|---|---|
| Colou e veio vazio | Rode `rm -rf ~/chave-navegador` e refaça o passo 3. Só vale antes do primeiro APK oficial |
| Esqueceu a senha | Mesma coisa, enquanto não houver APK oficial |
| Mandou a chave ou a senha na conversa por engano | Avise e crie outra chave antes de publicar |
