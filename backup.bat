@echo off
cd /d "%~dp0"
title Student Dashboard backup

rem Saves the database and uploaded files to the backups folder. Pass --quiet from a
rem scheduled task so the window closes by itself.
call npm run --silent db:backup
if errorlevel 1 echo Backup failed.
if not "%~1"=="--quiet" pause
