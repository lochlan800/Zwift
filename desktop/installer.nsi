; The installer of the Windows app (made by pack.mjs). It installs for the person who runs it, without asking for an administrator:
; the program in %LOCALAPPDATA%\Programs\Horbury Ride, the rides in %APPDATA%\Horbury Ride, where an update leaves them alone.
Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include WinVer.nsh
!include x64.nsh
!define NAME "Horbury Ride"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\HorburyRide"

Name "${NAME}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
RequestExecutionLevel user
ManifestDPIAware true
ShowInstDetails nevershow
ShowUninstDetails nevershow
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "${NAME} ${VERSION}"
VIProductVersion "${VERSION4}"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "CompanyName" "${NAME}"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Built with Electron and Chromium; see the folder licences"

!define MUI_ICON "${HERE}/icon.ico"
!define MUI_UNICON "${HERE}/icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${HERE}/side.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${HERE}/side.bmp"
!define MUI_WELCOMEPAGE_TITLE "Horbury Ride"
!define MUI_WELCOMEPAGE_TEXT "This puts Horbury Ride on your computer: four rides round Horbury, Wakefield and Leeds, with your own trainer over Bluetooth.$\r$\n$\r$\nIt needs no internet, and you find it in the Start menu and on your desktop afterwards.$\r$\n$\r$\nPress Install to start."
!define MUI_FINISHPAGE_TITLE "Ready to ride"
!define MUI_FINISHPAGE_TEXT "Horbury Ride is on your computer.$\r$\n$\r$\nWake your trainer with a few pedal strokes, then press Pair devices in the game."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${NAME}.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start Horbury Ride now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; a program that is running can't be replaced
!macro CLOSED un
Function ${un}WaitClosed
  again:
    IfFileExists "$INSTDIR\${NAME}.exe" 0 gone
    ClearErrors
    FileOpen $0 "$INSTDIR\${NAME}.exe" a
    IfErrors 0 free
    IfSilent 0 ask
    Sleep 1000
    IntOp $1 $1 + 1
    IntCmp $1 20 0 again 0
    Abort
  ask:
    MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "Horbury Ride is still open. Close it, then press Retry." IDRETRY again
    Abort
  free:
    FileClose $0
  gone:
FunctionEnd
!macroend
!insertmacro CLOSED ""
!insertmacro CLOSED "un."

; only a folder that is ours is ever emptied (somebody may have moved the uninstaller to another place and start it there)
!macro EMPTY un
Function ${un}Empty
  StrCpy $2 0
  ${If} $INSTDIR == "$LOCALAPPDATA\Programs\${NAME}"
    StrCpy $2 1
  ${ElseIf} ${FileExists} "$INSTDIR\${NAME}.exe"
  ${AndIf} ${FileExists} "$INSTDIR\resources\app.asar"
    StrCpy $2 1
  ${EndIf}
  ${If} $2 == 1
    RMDir /r "$INSTDIR"
  ${EndIf}
FunctionEnd
!macroend
!insertmacro EMPTY ""
!insertmacro EMPTY "un."

Function .onInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "Horbury Ride needs Windows 10 or 11."
    Abort
  ${EndIf}
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "Horbury Ride needs a 64-bit Windows."
    Abort
  ${EndIf}
FunctionEnd

Section "Install"
  SetShellVarContext current
  StrCpy $1 0
  Call WaitClosed
  ; the last version goes first, so that nothing old is left lying about (the rides are elsewhere)
  Call Empty
  SetOutPath "$INSTDIR"
  File /r "${APP}/*.*"
  WriteUninstaller "$INSTDIR\Uninstall ${NAME}.exe"
  CreateShortCut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\${NAME}.exe"
  CreateShortCut "$DESKTOP\${NAME}.lnk" "$INSTDIR\${NAME}.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "${NAME}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\${NAME}.exe"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall ${NAME}.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall ${NAME}.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${SIZE_KB}
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  StrCpy $1 0
  Call un.WaitClosed
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  Call un.Empty
  DeleteRegKey HKCU "${KEY}"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Delete your saved rides and best times as well?" /SD IDNO IDNO keep
  RMDir /r "$APPDATA\${NAME}"
  keep:
SectionEnd
