@echo off
setlocal
title Student Dashboard

rem Always work from this file's folder, even when run as administrator.
cd /d "%~dp0"

set "PG_SERVICE=postgresql-x64-18"
set "DEV_URL=http://localhost:3000"

rem run.bat calls itself with this flag to open the browser once the server is up.
if "%~1"=="--open-browser" goto :open_browser

echo.
echo   Student Dashboard
echo   -----------------
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Download it from https://nodejs.org
  goto :fail
)

if not exist ".env" (
  echo [ERROR] The .env file is missing. It holds the database connection details.
  goto :fail
)

rem Already running? Just open it instead of starting a second copy.
netstat -ano | findstr /c:"LISTENING" | findstr /c:":3000 " >nul
if not errorlevel 1 (
  echo The app is already running. Opening it in your browser...
  start "" "%DEV_URL%"
  exit /b 0
)

rem PostgreSQL normally starts with Windows. Start it here if it has stopped.
sc query "%PG_SERVICE%" | findstr /c:"RUNNING" >nul
if errorlevel 1 (
  echo Starting PostgreSQL...
  net start "%PG_SERVICE%" >nul 2>&1
  if errorlevel 1 (
    echo [ERROR] PostgreSQL is not running and could not be started.
    echo Right-click run.bat and choose "Run as administrator", then try again.
    goto :fail
  )
)

if not exist "node_modules\" (
  echo Installing packages. This only happens the first time...
  call npm install
  if errorlevel 1 (
    echo [ERROR] Could not install packages. Check your internet connection.
    goto :fail
  )
)

echo Updating the database...
call npm run --silent db:migrate
if errorlevel 1 (
  echo [ERROR] Could not update the database. Check DATABASE_URL in .env
  goto :fail
)

rem The fast version is built once and rebuilt only when the code has changed.
node scripts
eeds-build.mjs
if errorlevel 1 (
  echo Preparing the app. This takes a minute or two after an update...
  call npm run --silent build
  if errorlevel 1 (
    echo [ERROR] The app could not be prepared. See the messages above.
    goto :fail
  )
)

echo.
echo   App address: %DEV_URL%
echo   Keep this window open while you use the app.
echo   To stop it, close this window.
echo.

start "" /b cmd /c ""%~f0" --open-browser"

call npm run --silent start
if errorlevel 1 goto :fail
exit /b 0

:fail
echo.
pause
exit /b 1

:open_browser
rem Waits up to a minute for the server, then opens the browser.
for /l %%i in (1,1,60) do (
  netstat -ano | findstr /c:"LISTENING" | findstr /c:":3000 " >nul
  if not errorlevel 1 (
    start "" "%DEV_URL%"
    exit /b 0
  )
  ping -n 2 127.0.0.1 >nul
)
exit /b 0
