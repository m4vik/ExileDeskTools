!macro stop_bundled_market
  Push $0
  Push $1
  Push $2
  ${If} ${FileExists} "$INSTDIR\market-runtime\node.exe"
    StrCpy $2 "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"
    IfFileExists "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe" 0 +2
    StrCpy $2 "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
    System::Call 'kernel32::SetEnvironmentVariableW(w "EXILE_DESK_INSTALL_RUNTIME", w "$INSTDIR\market-runtime\node.exe") i .r0'
    nsExec::ExecToStack /TIMEOUT=20000 `"$2" -NoLogo -NoProfile -NonInteractive -Command "$$ErrorActionPreference='Stop'; Get-Process -Name node -ErrorAction SilentlyContinue | Where-Object Path -EQ $$env:EXILE_DESK_INSTALL_RUNTIME | ForEach-Object { if (-not $$_.HasExited) { try { $$_.Kill() } catch { if (-not $$_.HasExited) { throw } }; if (-not $$_.WaitForExit(5000)) { exit 1 } } }; exit 0"`
    Pop $0
    Pop $1
    System::Call 'kernel32::SetEnvironmentVariableW(w "EXILE_DESK_INSTALL_RUNTIME", p 0) i .r2'
    ${If} $0 != 0
      MessageBox MB_ICONSTOP "Exile Desk: could not stop the local market server ($0). Close it and retry." /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
  Pop $2
  Pop $1
  Pop $0
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro stop_bundled_market
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro stop_bundled_market
!macroend
