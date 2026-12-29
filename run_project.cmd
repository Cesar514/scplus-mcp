@echo off
setlocal
if not exist "%~dp0build\index.js" (
  echo Missing build\index.js. See README.md for setup. 1>&2
  set "rc=1"
  goto failed
)
node "%~dp0build\index.js" %*
set "rc=%errorlevel%"
if "%rc%"=="0" exit /b 0
:failed
timeout /t 8 >nul 2>&1
exit /b %rc%
