@echo off
rem Point LinkBots back at the old DSH home (D:\LinkBot\data). Rollback only:
rem this changes %APPDATA%\LinkBot\locations.json and nothing else.
rem
rem Keep this file ASCII-only: cmd.exe parses .cmd in the OEM code page (936 on a
rem Chinese Windows), so UTF-8 Chinese text here turns into garbled commands.
rem chcp 65001 below makes the Node script's UTF-8 output readable instead.
setlocal
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo [x] node not found. Install Node.js or add it to PATH.
  pause
  exit /b 1
)
node "%~dp0tools\restore-old-data.mjs" %*
rem Save the exit code first: pause overwrites ERRORLEVEL.
set "CODE=%ERRORLEVEL%"
echo.
pause
exit /b %CODE%
