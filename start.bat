@echo off
rem L1: double-click to start amongPolypotes in Docker and open the setup page.
rem Needs Docker Desktop (https://www.docker.com/products/docker-desktop/). Nothing to type.
setlocal
cd /d "%~dp0"
title amongPolypotes

echo === amongPolypotes ===
echo.

where docker >nul 2>nul
if errorlevel 1 (
  echo Docker Desktop is not installed.
  echo Install it from https://www.docker.com/products/docker-desktop/ then double-click start.bat again.
  echo.
  pause
  exit /b 1
)

docker info >nul 2>nul
if not errorlevel 1 goto docker_ready

echo Starting Docker Desktop...
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
set /a tries=0
:wait_docker
timeout /t 3 /nobreak >nul
docker info >nul 2>nul
if not errorlevel 1 goto docker_ready
set /a tries+=1
if %tries% lss 60 goto wait_docker
echo.
echo Docker Desktop did not start. Open Docker Desktop yourself, wait until it says it is running,
echo then double-click start.bat again.
echo.
pause
exit /b 1

:docker_ready
echo Building and starting the game (the first time takes a few minutes)...
docker compose up -d --build
if errorlevel 1 (
  echo.
  echo The game could not start. Read the messages above, or ask for help.
  echo.
  pause
  exit /b 1
)

echo Waiting for the game...
set /a tries=0
:wait_game
curl -s -o nul http://localhost:3000/ >nul 2>nul
if not errorlevel 1 goto game_ready
set /a tries+=1
if %tries% geq 60 goto game_ready
timeout /t 1 /nobreak >nul
goto wait_game

:game_ready
start "" http://localhost:3000/setup
echo.
echo The game is running: http://localhost:3000/setup
echo It keeps running in Docker after you close this window. To stop it, double-click stop.bat.
echo.
timeout /t 15
