#!/usr/bin/env bash
# Cria a chave de assinatura do navegador dentro do celular, pelo Termux.
#
# Não usa a internet e não mostra a chave nem a senha na tela.
# A chave só sai daqui de dois jeitos: você cola no GitHub e você guarda a cópia.
set -euo pipefail
umask 077

PASTA="$HOME/chave-navegador"
CHAVE="$PASTA/navegador.p12"

parar() { printf '\nPAREI: %s\n' "$1" >&2; exit 1; }
esperar() { printf '\n%s\nDepois, aperte Enter aqui. ' "$1"; read -r _; }

# O Termux entende este código como "copie isto". O texto não aparece na tela.
copiar() { printf '\033]52;c;%s\a' "$(printf '%s' "$1" | base64 | tr -d '\n')"; }

command -v openssl >/dev/null || parar "falta o openssl. Rode: pkg install -y openssl-tool"
[ ! -e "$CHAVE" ] || parar "já existe uma chave em $CHAVE. Não crio outra por cima: sem a primeira, o app não atualiza mais."

echo "Invente uma senha com 16 letras ou números, ou mais. Ela não aparece enquanto você digita."
read -rsp "Senha: " SENHA; echo
[ "${#SENHA}" -ge 16 ] || parar "a senha tem menos de 16 caracteres. Rode de novo."
read -rsp "Repita: " OUTRA; echo
[ "$SENHA" = "$OUTRA" ] || parar "as senhas são diferentes. Rode de novo."
export SENHA

mkdir -p "$PASTA"
trap 'rm -f "$PASTA/tmp-chave.pem" "$PASTA/tmp-cert.pem"' EXIT
openssl req -x509 -newkey rsa:4096 -sha256 -days 10950 -subj "/CN=Navegador" \
  -keyout "$PASTA/tmp-chave.pem" -out "$PASTA/tmp-cert.pem" -passout env:SENHA 2>/dev/null
openssl pkcs12 -export -name navegador -inkey "$PASTA/tmp-chave.pem" -in "$PASTA/tmp-cert.pem" \
  -passin env:SENHA -passout env:SENHA -out "$CHAVE"
openssl pkcs12 -in "$CHAVE" -passin env:SENHA -noout 2>/dev/null || { rm -f "$CHAVE"; parar "a chave saiu com defeito. Rode de novo."; }
DIGITAL=$(openssl x509 -in "$PASTA/tmp-cert.pem" -noout -fingerprint -sha256 | cut -d= -f2)
rm -f "$PASTA/tmp-chave.pem" "$PASTA/tmp-cert.pem"
# Daqui em diante abrem outros programas, e nenhum deles precisa da senha.
unset SENHA OUTRA
echo "Chave criada."

copiar "$(base64 < "$CHAVE" | tr -d '\n')"
esperar "1) A chave está copiada. Cole no GitHub, no segredo CHAVE_ANDROID, e salve."
copiar " "

if command -v termux-open >/dev/null; then
  esperar "2) Vou abrir o menu de compartilhar. Guarde o arquivo navegador.p12 no seu Google Drive."
  termux-open --send "$CHAVE" || true
  esperar "Confira no Drive se o arquivo está lá."
else
  echo "2) Guarde uma cópia de $CHAVE em um lugar seguro."
fi

printf '\nPronto. Impressão digital, que é pública e pode ir para a conversa:\n%s\n' "$DIGITAL"
