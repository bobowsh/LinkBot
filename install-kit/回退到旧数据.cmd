@echo off
rem 从 LinkBots 回退到旧的 Link Harness 数据目录 D:\LinkBot\data。
rem
rem 只改 %APPDATA%\LinkBot\locations.json，不动任何数据文件。
rem 旧安装程序仍在 D:\LinkBot\app，数据一直没被动过。
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo [x] 没找到 node。请确认 Node.js 已安装并在 PATH 里。
  pause
  exit /b 1
)
node "%~dp0tools\restore-old-data.mjs"
rem 先把退出码存下来：pause 会覆盖 ERRORLEVEL。
set "CODE=%ERRORLEVEL%"
echo.
pause
exit /b %CODE%
