; Guide PDF dans Documents\CLARA Genesis (inclus automatiquement par electron-builder).
!macro customInstall
  CreateDirectory "$DOCUMENTS\CLARA Genesis"
  ClearErrors
  CopyFiles /SILENT "$INSTDIR\resources\guide\CLARA-Genesis-Guide-complet.pdf" "$DOCUMENTS\CLARA Genesis"
  ClearErrors
!macroend

; Desinstallation (pas lors d'une mise a jour) : retire le guide, et le dossier seulement s'il est vide.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    Delete "$DOCUMENTS\CLARA Genesis\CLARA-Genesis-Guide-complet.pdf"
    RMDir "$DOCUMENTS\CLARA Genesis"
  ${endIf}
!macroend
