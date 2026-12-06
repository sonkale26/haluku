@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title haluku

rem haluku'yu Claude Desktop olmadan calistirir (B plani).
rem Node.js ya bu klasordeki "node" klasorunde ya da bilgisayarda kurulu olmali.

set "NODE_EXE=%~dp0node\node.exe"
if exist "%NODE_EXE%" goto calistir
set "NODE_EXE=node"
where node >nul 2>nul
if not errorlevel 1 goto calistir

echo.
echo  Node.js bulunamadi.
echo  1. nodejs.org sitesinden Windows icin ZIP surumunu indirin.
echo  2. ZIP icindeki klasoru buraya cikarin ve adini node yapin.
echo     Sonuc su dosya olmali: %~dp0node\node.exe
echo  3. baslat.bat dosyasini yeniden calistirin.
echo.
pause
exit /b 1

:calistir
echo haluku baslatiliyor. Editor tarayicida acilacak.
echo Bu pencereyi kapatirsaniz editor de kapanir.
echo.
"%NODE_EXE%" "%~dp0dist\server\server.mjs" --http-only --open
echo.
pause
