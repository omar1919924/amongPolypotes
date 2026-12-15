@echo off
rem L1: double-click to stop amongPolypotes. The badges, missions and saved game stay in the data folder.
setlocal
cd /d "%~dp0"
title amongPolypotes
echo Stopping amongPolypotes...
docker compose down
echo.
echo Stopped. Double-click start.bat to play again.
echo.
timeout /t 10
