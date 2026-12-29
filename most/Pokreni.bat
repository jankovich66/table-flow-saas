@echo off
chcp 65001 >nul
title Table Flow Most
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Nedostaje Node.js 22 ili noviji. Preuzmi LTS verziju sa https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\typescript (
  echo Prvo pokretanje, sačekaj oko minut...
  call npm ci --no-fund --no-audit
  if errorlevel 1 goto greska
)
call npm run --silent build
if errorlevel 1 goto greska
rem Prozor se otvara malo posle programa, da stranica ne naidje na prazno.
if not "%MOST_BEZ_PREGLEDACA%"=="1" start "" /min cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:4310"
node dist\src\main.js
if errorlevel 1 goto greska
exit /b 0
:greska
echo.
echo Most nije pokrenut. Razlog piše iznad.
pause
exit /b 1
