; The DSH runtime travels as ONE 7z archive, $INSTDIR\resources\dsh-runtime.7z (extraResources),
; and is unpacked here, once, into $INSTDIR\resources\dsh-runtime. As an archive the install carries
; a single file instead of tens of thousands, and each file is written once.
;
; NSIS has no tar support, while electron-builder's own toolchain ships Nsis7z, which reads 7z.
;
; A failed unpack does not stop the install: the archive is kept and the first start unpacks it
; from there (src/runtime.mjs), which reports the failure on the boot page.

!macro customInstall
  ${If} ${FileExists} "$INSTDIR\resources\dsh-runtime.7z"
    RMDir /r "$INSTDIR\resources\dsh-runtime"
    CreateDirectory "$INSTDIR\resources\dsh-runtime"
    SetOutPath "$INSTDIR\resources\dsh-runtime"
    Nsis7z::Extract "$INSTDIR\resources\dsh-runtime.7z"
    Pop $0
    SetOutPath "$INSTDIR"
    ${If} $0 != ""
      DetailPrint "LinkBots: the DSH runtime archive could not be unpacked ($0); the first start will try again."
    ${Else}
      Delete "$INSTDIR\resources\dsh-runtime.7z"
    ${EndIf}
  ${EndIf}
!macroend
