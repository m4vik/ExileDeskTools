@echo off
rem ExileDesk Trade - one-click Windows build.
rem   1. backend  -> desktop\backend-bin\poe2arb-backend.exe   (PyInstaller, via desktop\build-backend.sh + its smoke test)
rem   2. frontend -> desktop\app-dist\                         (Vite)
rem   3. desktop  -> desktop\release\ExileDesk-Trade-Setup-<ver>.exe  (NSIS installer)
rem                  desktop\release\ExileDesk-Trade-<ver>-win-x64.zip (portable)
rem Needs: Node 22+, Python 3.12, Git for Windows (bash). Nothing is published; upload the release yourself.
setlocal EnableExtensions
cd /d "%~dp0"

rem ---- Python 3.12 -------------------------------------------------------------------------
set "PY="
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not defined PY if exist "%ProgramFiles%\Python312\python.exe" set "PY=%ProgramFiles%\Python312\python.exe"
if not defined PY (
  for /f "delims=" %%P in ('py -3.12 -c "import sys;print(sys.executable)" 2^>nul') do set "PY=%%P"
)
if not defined PY (
  echo [!] Python 3.12 not found. Install it:  winget install -e --id Python.Python.3.12 --source winget --scope user
  exit /b 1
)
echo [i] Python: %PY%

rem ---- Git Bash (runs the shared backend build script) -------------------------------------
set "BASH="
if exist "%ProgramFiles%\Git\bin\bash.exe" set "BASH=%ProgramFiles%\Git\bin\bash.exe"
if not defined BASH if exist "%ProgramFiles(x86)%\Git\bin\bash.exe" set "BASH=%ProgramFiles(x86)%\Git\bin\bash.exe"
if not defined BASH if exist "%LOCALAPPDATA%\Programs\Git\bin\bash.exe" set "BASH=%LOCALAPPDATA%\Programs\Git\bin\bash.exe"
if not defined BASH (
  echo [!] Git for Windows ^(bash.exe^) not found. Install it:  winget install -e --id Git.Git
  exit /b 1
)

where npm >nul 2>nul || (echo [!] Node.js/npm not found. Install Node 22+. & exit /b 1)

rem ---- 1. backend -----------------------------------------------------------------------------
echo.
echo === [1/3] backend (PyInstaller) ===
set "PY_POSIX=%PY:\=/%"
"%BASH%" -lc "cd \"$(cygpath -u '%~dp0')desktop\" && PY=\"$(cygpath -u '%PY_POSIX%')\" ./build-backend.sh" || (echo [!] backend build failed & exit /b 1)

rem ---- 2. frontend ----------------------------------------------------------------------------
echo.
echo === [2/3] frontend (Vite) ===
pushd frontend
if not exist node_modules (call npm ci --no-audit --no-fund || (popd & echo [!] frontend npm ci failed & exit /b 1))
call npm run build || (popd & echo [!] frontend build failed & exit /b 1)
popd
if exist desktop\app-dist rmdir /s /q desktop\app-dist
robocopy frontend\dist desktop\app-dist /E /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (echo [!] copying frontend\dist failed & exit /b 1)

rem ---- 3. Electron installer + portable zip ---------------------------------------------------
echo.
echo === [3/3] Electron (NSIS installer + zip) ===
pushd desktop
if not exist node_modules (call npm ci --no-audit --no-fund || (popd & echo [!] desktop npm ci failed & exit /b 1))
rem The bundled market seed is optional (no seed channel in the fork): an empty folder keeps
rem electron-builder's extraResources happy and the app crawls market history live on first run.
if not exist market-seed mkdir market-seed
rem --dir: only the unpacked app (release\win-unpacked), for the Exile Desk installer (Build-Installer.ps1).
if /i "%~1"=="--dir" (
  call npx electron-builder --win --dir --publish never || (popd & echo [!] electron-builder failed & exit /b 1)
) else (
  call npx electron-builder --win --publish never || (popd & echo [!] electron-builder failed & exit /b 1)
)
popd

echo.
echo === done ===
dir /b desktop\release\*.exe desktop\release\*.zip 2>nul
echo Output folder: %~dp0desktop\release
endlocal
