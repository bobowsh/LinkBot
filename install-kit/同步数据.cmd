@echo off
rem 把旧 DSH 数据目录 D:\LinkBot\data 增量同步到 LinkBots 的 D:\LinkBots\data。
rem
rem 什么时候用：你还在用旧的 Link Harness（桌面上的「Link Harness」），它一直往
rem D:\LinkBot\data 写新会话/附件/任务。等你想正式切到 LinkBots 时，先完全退出
rem 旧 Link Harness，再双击本脚本，然后启动 LinkBots。
rem
rem 只复制更新过的文件，不删除任何东西；旧目录原样保留可作备份。
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo [x] 没找到 node。请确认 Node.js 已安装并在 PATH 里。
  pause
  exit /b 1
)
node "%~dp0tools\sync-data.mjs" %*
set "CODE=%ERRORLEVEL%"
echo.
if "%CODE%"=="0" (echo [ok] 完成) else (echo [x] 未完成，退出码 %CODE%)
pause
exit /b %CODE%
