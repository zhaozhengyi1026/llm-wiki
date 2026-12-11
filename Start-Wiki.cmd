@echo off
setlocal
cd /d "%~dp0"
call npm run start:local -- --open
if errorlevel 1 pause
