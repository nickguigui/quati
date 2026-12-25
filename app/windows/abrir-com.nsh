; Põe o app em "Abrir com" para .html, .htm e .zip, sem virar o padrão de nenhum.
;
; O padrão é o valor sem nome da chave `.zip`, que este arquivo nunca escreve. Por isso não há
; `fileAssociations` no tauri.conf.json: ele escreveria.

!macro OFERECER EXTENSAO
  WriteRegStr HKCU "Software\Classes\${EXTENSAO}\OpenWithProgids" "${BUNDLEID}.arquivo" ""
!macroend

; Outros programas usam as mesmas chaves: `/ifempty` só apaga a que ficou sem valor e sem subchave.
!macro DEIXAR_DE_OFERECER EXTENSAO
  DeleteRegValue HKCU "Software\Classes\${EXTENSAO}\OpenWithProgids" "${BUNDLEID}.arquivo"
  DeleteRegKey /ifempty HKCU "Software\Classes\${EXTENSAO}\OpenWithProgids"
  DeleteRegKey /ifempty HKCU "Software\Classes\${EXTENSAO}"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\${BUNDLEID}.arquivo" "" "${PRODUCTNAME}"
  WriteRegStr HKCU "Software\Classes\${BUNDLEID}.arquivo\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\${BUNDLEID}.arquivo\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  !insertmacro OFERECER ".html"
  !insertmacro OFERECER ".htm"
  !insertmacro OFERECER ".zip"
  !insertmacro UPDATEFILEASSOC
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Na atualização a versão nova vem logo atrás. Tirar daqui faria o Windows esquecer a escolha de
  ; quem marcou o app como padrão.
  ${If} $UpdateMode <> 1
    !insertmacro DEIXAR_DE_OFERECER ".html"
    !insertmacro DEIXAR_DE_OFERECER ".htm"
    !insertmacro DEIXAR_DE_OFERECER ".zip"
    DeleteRegKey HKCU "Software\Classes\${BUNDLEID}.arquivo"
    !insertmacro UPDATEFILEASSOC
  ${EndIf}
!macroend
