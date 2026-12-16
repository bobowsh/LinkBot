@echo off
rem Copy new or changed files from the old DSH home (D:\LinkBot\data) into the
rem LinkBots home (D:\LinkBots\data). Incremental only: nothing is ever deleted.
rem
rem When to run it: the old Link Harness keeps writing its own D:\LinkBot\data.
rem Fully quit it first, run this, then start LinkBots.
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
node "%~dp0tools\sync-data.mjs" %*
rem Save the exit code first: pause overwrites ERRORLEVEL.
set "CODE=%ERRORLEVEL%"
echo.
pause
exit /b %CODE%
