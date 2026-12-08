!macro customInit
  ; A stale SpectorClient process can keep app.asar / DLLs / the EXE locked and
  ; cause "Failed to uninstall old application files". The update/manual
  ; installer is a differently named process, so this only targets the installed
  ; launcher executable. taskkill is synchronous; the short wait gives Windows
  ; time to release file handles before electron-builder's uninstall step begins.
  nsExec::ExecToStack '"$SYSDIR\\taskkill.exe" /F /T /IM "SpectorClient.exe"'
  Pop $0
  Pop $1
  Sleep 1200
!macroend

; electron-builder keeps the original .lnk on an in-place update. Refresh the
; target, working directory, and shell identity after the new files are present.
!macro refreshSpectorShortcut link
  ${If} ${FileExists} "${link}"
    ClearErrors
    CreateShortCut "${link}" "$appExe" "" "$INSTDIR\resources\spectorclient.ico" 0 SW_SHOWNORMAL "" "${PRODUCT_NAME}"
    ${IfNot} ${Errors}
      WinShell::SetLnkAUMI "${link}" "${APP_ID}"
      System::Call 'shell32::SHChangeNotify(i 0x2000, i 5, w "${link}", p 0)'
    ${EndIf}
    ClearErrors
  ${EndIf}
!macroend

!macro customInstall
  SetOutPath "$INSTDIR"
  !insertmacro refreshSpectorShortcut "$newStartMenuLink"
  ${IfNot} ${isNoDesktopShortcut}
    !insertmacro refreshSpectorShortcut "$newDesktopLink"
  ${EndIf}

  ; Pins belong to an individual user, even for an all-users installation.
  ; Update an existing SpectorClient pin without creating a new pin.
  SetShellVarContext current
  !insertmacro refreshSpectorShortcut "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\${SHORTCUT_NAME}.lnk"
  ${If} $installMode == "all"
    SetShellVarContext all
  ${EndIf}
!macroend
