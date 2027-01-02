; What the installer and the uninstaller do beyond electron-builder's templates
; (specs/014-desktop-app/contracts/packaging.md, "Installer").

!include MUI2.nsh
!include nsDialogs.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include TextFunc.nsh
!include WordFunc.nsh

; The place that does not move; desktop/data-folder.ts has the same.
!define SANCTUM_HOME "$LOCALAPPDATA\GithubSanctum"
; The same number as in scripts/desktop-build.ts, which fails when a packed file has a longer path.
!define LONGEST_PATH 185

; In the installer: the folder to write to location.txt, empty when location.txt stays as it is.
Var DataDir

!macro ReadLocation RESULT
  StrCpy ${RESULT} ""
  ClearErrors
  FileOpen $R8 "${SANCTUM_HOME}\location.txt" r
  ${IfNot} ${Errors}
    FileReadUTF16LE $R8 ${RESULT}
    FileClose $R8
    ${TrimNewLines} "${RESULT}" ${RESULT}
  ${EndIf}
  ClearErrors
!macroend

; RESULT is not 0 when PATH has letters outside plain English: the PostgreSQL programs cannot open such a
; path, and changing them would cost their publisher's signature (research R2).
; 20127 is US-ASCII, 0x400 forbids replacing a letter by a similar one.
!macro HasAccents PATH RESULT
  System::Call 'kernel32::WideCharToMultiByte(i 20127, i 0x400, w "${PATH}", i -1, m .r8, i ${NSIS_MAX_STRLEN}, p 0, *i .r9) i .r7'
  StrCpy ${RESULT} $9
  ${If} $7 == 0
    StrCpy ${RESULT} 1
  ${EndIf}
!macroend

; For the current user only: skips the page that offers "all users".
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Replaces the builder's check, which ends every program in the folder by force, PostgreSQL included.
!macro customCheckAppRunning
  ; Without this a damaged app would wait for an answer to Windows' own "file not found" message.
  System::Call 'kernel32::SetErrorMode(i 1)'
  System::Call 'kernel32::SetEnvironmentVariable(t "SANCTUM_DIR", t "$INSTDIR\")'
  ${Do}
    ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ; It gives up by itself after 60 seconds; the limit is for a damaged app that does not get that far.
      nsExec::Exec /TIMEOUT=90000 '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit'
      Pop $R1
    ${EndIf}
    ; What counts is that nothing runs from the folder any more. The last processes may need a moment.
    ${For} $R2 1 5
      ; 10: nothing runs. Anything else, a failure of this check too, counts as running.
      nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$$ErrorActionPreference = 'Stop'; if (@(Get-CimInstance Win32_Process | Where-Object { $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$env:SANCTUM_DIR, 'OrdinalIgnoreCase') -and $$_.Name -ne '${UNINSTALL_FILENAME}' }).Count) { exit 1 } else { exit 10 }"`
      Pop $R1
      ${If} $R1 == 10
        ${Break}
      ${EndIf}
      Sleep 1000
    ${Next}
    ${If} $R1 == 10
      ${Break}
    ${EndIf}
    ${If} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${PRODUCT_NAME} is still running. Quit it, then choose Retry." /SD IDCANCEL IDCANCEL`
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${Loop}
!macroend

; One rename instead of thousands of deletions while the folder is in place (research R8).
!macro customRemoveFiles
  SetOutPath $TEMP
  !insertmacro RemoveOldFolder
  ; A program that has just ended, or a virus scanner, can keep a file open for a moment longer.
  ${For} $R2 1 20
    Rename "$INSTDIR" "$INSTDIR.old"
    ${IfNot} ${FileExists} "$INSTDIR\*.*"
      ${Break}
    ${EndIf}
    Sleep 500
  ${Next}
  ClearErrors
  ${If} ${FileExists} "$INSTDIR\*.*"
    SetErrorLevel 2
    Abort "A file of ${PRODUCT_NAME} is in use. Nothing was changed."
  ${EndIf}
  !insertmacro RemoveOldFolder
!macroend

!macro RemoveOldFolder
  ${If} ${FileExists} "$INSTDIR.old\*.*"
    nsExec::Exec `"$SYSDIR\cmd.exe" /d /c rd /s /q "\\?\$INSTDIR.old"`
    Pop $R1
  ${EndIf}
!macroend

!ifdef BUILD_UNINSTALLER

; The app registers its start at sign-in itself (src/server/autostart.ts). An update keeps it, and so does a
; value that starts another program under the same name: a checkout of the web version uses it too.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "GithubSanctum"
    StrCpy $1 '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
    StrLen $2 $1
    StrCpy $0 $0 $2
    ${If} $0 == $1
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "GithubSanctum"
    ${EndIf}
  ${EndIf}
!macroend

!macro customUnInit
  !insertmacro ReadLocation $DataDir
  ${If} $DataDir == ""
    StrCpy $DataDir "${SANCTUM_HOME}\data"
  ${EndIf}
!macroend

!macro customUnWelcomePage
  !insertmacro MUI_UNPAGE_WELCOME
  !define MUI_FINISHPAGE_TEXT "${PRODUCT_NAME} was removed. Your data was kept in:$\r$\n$\r$\n$DataDir$\r$\n$\r$\nDelete that folder yourself if you no longer need it."
!macroend

!else

Var MissingDir ; the folder named in location.txt when it is not there
Var DataDirBox
Var DataDirNote

; Sets $0 to the reason why $DataDir cannot be used, or to nothing.
Function CheckDataDir
  StrCpy $0 ""
  StrCpy $1 $DataDir 1 -1
  ${If} $1 == "\"
    StrCpy $DataDir $DataDir -1
  ${EndIf}
  StrCpy $1 $DataDir 2 1
  ${If} $1 != ":\"
    StrCpy $0 "Choose a folder on a drive of this computer, for example D:\GithubSanctum."
    Return
  ${EndIf}

  !insertmacro HasAccents "$DataDir" $1
  ${If} $1 != 0
    StrCpy $0 "The database cannot use a folder with accented letters in its path. Choose one with plain English letters, for example D:\GithubSanctum."
    Return
  ${EndIf}

  StrCpy $1 $DataDir 3
  System::Call 'kernel32::GetDriveType(t "$1") i .r2'
  ${If} $2 == 4
    StrCpy $0 "This folder is on a network drive. The database needs a drive of this computer."
    Return
  ${EndIf}
  ; FILE_PERSISTENT_ACLS: without it the folder cannot be limited to this Windows account.
  System::Call 'kernel32::GetVolumeInformation(t "$1", p 0, i 0, p 0, p 0, *i .r2, p 0, i 0) i .r3'
  IntOp $2 $2 & 8
  ${If} $3 == 0
  ${OrIf} $2 == 0
    StrCpy $0 "Drive $1 cannot limit a folder to your Windows account. Choose a folder on an NTFS drive."
    Return
  ${EndIf}

  StrLen $1 "$INSTDIR\"
  StrCpy $1 "$DataDir\" $1
  ${If} $1 == "$INSTDIR\"
    StrCpy $0 "This folder is inside the app's own folder, which is replaced by every update. Choose another one."
    Return
  ${EndIf}

  ${DirState} "$DataDir" $1
  ${If} $1 == 1
  ${AndIfNot} ${FileExists} "$DataDir\pgdata\PG_VERSION"
    StrCpy $0 "This folder is not empty. Choose an empty or a new folder."
    Return
  ${EndIf}

  ClearErrors
  CreateDirectory "$DataDir"
  FileOpen $2 "$DataDir\write.test" w
  ${If} ${Errors}
    StrCpy $0 "This folder cannot be written to. Choose another one."
  ${Else}
    FileClose $2
    Delete "$DataDir\write.test"
  ${EndIf}
  ${If} $1 == -1
    RMDir "$DataDir" ; made again when the installation has worked
  ${EndIf}
FunctionEnd

!macro customInit
  Call ReadChoices
!macroend

Function ReadChoices
  StrLen $0 "$INSTDIR\"
  IntOp $0 $0 + ${LONGEST_PATH}
  ${If} $0 > 259
    MessageBox MB_OK|MB_ICONSTOP "The folder $INSTDIR has a name too long for Windows to hold all files of ${PRODUCT_NAME}." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}

  !insertmacro HasAccents "$INSTDIR" $1
  ${If} $1 != 0
    MessageBox MB_OK|MB_ICONSTOP "${PRODUCT_NAME} cannot be installed for this Windows account: its folder has accented letters in its path, which the database cannot use.$\r$\n$\r$\n$INSTDIR" /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}

  !insertmacro ReadLocation $MissingDir
  ${If} $MissingDir != ""
  ${AndIf} ${FileExists} "$MissingDir\*.*"
    StrCpy $DataDir "" ; an update, or a new installation over kept data
    Return
  ${EndIf}

  ${GetParameters} $1
  ClearErrors
  ${GetOptions} $1 "/DATADIR=" $DataDir
  ${If} ${Errors}
    ${If} ${Silent}
    ${AndIf} $MissingDir != ""
      StrCpy $DataDir "" ; the app names the missing folder when it starts
      Return
    ${EndIf}
    StrCpy $DataDir "${SANCTUM_HOME}\data"
  ${EndIf}
  ${If} ${Silent}
    Call CheckDataDir
    ${If} $0 != ""
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
FunctionEnd

!macro customPageAfterChangeDir
  Page custom DataDirPage DataDirLeave
!macroend

Function DataDirPage
  ${If} $DataDir == ""
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Data folder" "Choose where ${PRODUCT_NAME} keeps your data."
  nsDialogs::Create 1018
  Pop $0
  ${If} $MissingDir == ""
    ${NSD_CreateLabel} 0 0 100% 36u "The folder will hold the database, its backups, the logs and your saved keys. It stays when you update or remove the app. You can keep the default."
  ${Else}
    ${NSD_CreateLabel} 0 0 100% 36u "The folder used until now was not found: $MissingDir$\r$\nIf it is on a drive that is not connected, cancel, connect the drive and start again. Another folder starts with an empty database."
  ${EndIf}
  Pop $0
  ${NSD_CreateLabel} 0 44u 100% 10u "&Data folder:"
  Pop $0
  ${NSD_CreateDirRequest} 0 56u 76% 13u "$DataDir"
  Pop $DataDirBox
  ${NSD_OnChange} $DataDirBox DataDirChanged
  ${NSD_CreateBrowseButton} 78% 56u 22% 13u "B&rowse..."
  Pop $0
  ${NSD_OnClick} $0 DataDirBrowse
  ${NSD_CreateLabel} 0 76u 100% 20u ""
  Pop $DataDirNote
  Push $DataDirBox
  Call DataDirChanged
  GetDlgItem $0 $HWNDPARENT 3 ; Back: this is the first page the user sees
  EnableWindow $0 0
  nsDialogs::Show
FunctionEnd

Function DataDirChanged
  Pop $1
  ${NSD_GetText} $DataDirBox $1
  ${If} ${FileExists} "$1\pgdata\PG_VERSION"
    ${NSD_SetText} $DataDirNote "This folder already holds data of ${PRODUCT_NAME}. It will be used."
  ${Else}
    ${NSD_SetText} $DataDirNote ""
  ${EndIf}
FunctionEnd

Function DataDirBrowse
  Pop $1
  nsDialogs::SelectFolderDialog "Data folder" ""
  Pop $1
  ${If} $1 == "error"
    Return
  ${EndIf}
  ; A folder with other files in it cannot be used, but a new one inside it can.
  ${DirState} "$1" $2
  ${If} $2 == 1
  ${AndIfNot} ${FileExists} "$1\pgdata\PG_VERSION"
    StrCpy $2 $1 1 -1
    ${If} $2 == "\"
      StrCpy $1 $1 -1
    ${EndIf}
    StrCpy $1 "$1\GithubSanctum"
  ${EndIf}
  ${NSD_SetText} $DataDirBox "$1"
FunctionEnd

Function DataDirLeave
  ${NSD_GetText} $DataDirBox $DataDir
  Call CheckDataDir
  ${If} $0 != ""
    MessageBox MB_OK|MB_ICONEXCLAMATION "$0"
    Abort
  ${EndIf}
  StrCpy $2 ""
  ClearErrors
  ${WordFind} "$DataDir" "\OneDrive" "E+1{" $1
  ${IfNot} ${Errors}
    StrCpy $2 "OneDrive"
  ${EndIf}
  ClearErrors
  ${WordFind} "$DataDir" "\Dropbox" "E+1{" $1
  ${IfNot} ${Errors}
    StrCpy $2 "Dropbox"
  ${EndIf}
  ${If} $2 != ""
  ${AndIf} ${Cmd} `MessageBox MB_YESNO|MB_ICONEXCLAMATION "This folder is copied by $2, which can damage a database while the app is running. Use it anyway?" IDNO`
    Abort
  ${EndIf}
FunctionEnd

!macro customInstall
  ${If} $DataDir != ""
    ClearErrors
    CreateDirectory "$DataDir"
    CreateDirectory "${SANCTUM_HOME}"
    FileOpen $0 "${SANCTUM_HOME}\location.txt" w
    FileWriteUTF16LE /BOM $0 "$DataDir$\r$\n"
    FileClose $0
    ${If} ${Errors}
      ; Going on would make the app use the default folder without a word.
      MessageBox MB_OK|MB_ICONSTOP "The choice of data folder could not be saved in ${SANCTUM_HOME}. Run the installer again." /SD IDOK
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
  ; The template keeps a copy of the whole installer for an automatic updater, which this app has not.
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  ${GetParent} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}" $0
  RMDir "$0"
!macroend

!endif
