; Changes to the Windows setup. electron-builder reads this file by itself (it is in buildResources).
; An update shows the setup's progress bar, asks nothing, and opens SceneClaw again. Without this, /S would leave an empty screen for up to a minute.
!ifndef BUILD_UNINSTALLER
  ; "Who should this be installed for": an update stays where the program is
  !macro customInstallMode
    ${if} ${isUpdated}
      ${if} $hasPerMachineInstallation == "1"
      ${andIf} $hasPerUserInstallation == "0"
        StrCpy $isForceMachineInstall "1"
      ${else}
        StrCpy $isForceCurrentInstall "1"
      ${endIf}
    ${endIf}
  !macroend

  ; The last page, as electron-builder makes it, but an update skips it
  !macro customFinishPage
    Function StartApp
      ${if} ${isUpdated}
        StrCpy $1 "--updated"
      ${else}
        StrCpy $1 ""
      ${endif}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
    FunctionEnd
    Function finishPagePre
      ${if} ${isUpdated}
        ${if} ${isForceRun}
          Call StartApp ; the setup stays visible meanwhile: Windows checks a new program for some seconds before it opens
        ${endif}
        Abort
      ${endif}
    FunctionEnd
    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
    !define MUI_PAGE_CUSTOMFUNCTION_PRE finishPagePre
    !insertmacro MUI_PAGE_FINISH
  !macroend
!endif
