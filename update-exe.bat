@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

set "NO_PAUSE=0"
if /I "%~1"=="--no-pause" set "NO_PAUSE=1"

cd /d "%~dp0"
set "ROOT_DIR=%CD%"
set "TARGET_EXE=%ROOT_DIR%\MarkdownVision.exe"
set "RELEASE_EXE=%ROOT_DIR%\src-tauri\target\release\markdown-vision.exe"

if exist "%USERPROFILE%\.cargo\bin" (
    set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
)

echo ========================================================
echo   MarkdownVision - Update Root MarkdownVision.exe
echo ========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found. Please install Node.js first.
    goto :fail
)

where cargo >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Rust/Cargo not found. Please install Rust toolchain first.
    goto :fail
)

if not exist "%ROOT_DIR%\node_modules\typescript\bin\tsc" (
    echo [ERROR] node_modules not found. Please run npm install first.
    goto :fail
)

where cl >nul 2>&1
if errorlevel 1 (
    call :init_msvc
    if errorlevel 1 goto :fail
)

echo [1/4] Running TypeScript type check...
node "%ROOT_DIR%\node_modules\typescript\bin\tsc" --noEmit
if errorlevel 1 (
    echo [ERROR] TypeScript type check failed.
    goto :fail
)
echo       OK: TypeScript check passed.
echo.

echo [2/4] Building frontend production bundle (dist)...
node "%ROOT_DIR%\node_modules\vite\bin\vite.js" build
if errorlevel 1 (
    echo [ERROR] Vite frontend build failed.
    goto :fail
)
echo       OK: Frontend bundle built.
echo.

echo [3/4] Building Tauri Rust release binary...
if exist "%ROOT_DIR%\src-tauri\tauri.conf.json" (
    copy /b "%ROOT_DIR%\src-tauri\tauri.conf.json"+,, "%ROOT_DIR%\src-tauri\tauri.conf.json" >nul 2>&1
)
cargo build --release --features tauri/custom-protocol --manifest-path "%ROOT_DIR%\src-tauri\Cargo.toml"
if errorlevel 1 (
    echo [ERROR] Rust / Tauri release build failed.
    goto :fail
)

if not exist "%RELEASE_EXE%" (
    echo [ERROR] Release binary not found: %RELEASE_EXE%
    goto :fail
)
echo       OK: Rust release binary built.
echo.

echo [4/4] Updating root MarkdownVision.exe...
tasklist /FI "IMAGENAME eq MarkdownVision.exe" 2>nul | find /I "MarkdownVision.exe" >nul
if not errorlevel 1 (
    echo       Closing running MarkdownVision.exe...
    taskkill /F /IM MarkdownVision.exe >nul 2>&1
    ping -n 2 127.0.0.1 >nul
)

copy /Y "%RELEASE_EXE%" "%TARGET_EXE%" >nul
if errorlevel 1 (
    echo [ERROR] Failed to overwrite MarkdownVision.exe. Close any process locking it and retry.
    goto :fail
)

for %%F in ("%TARGET_EXE%") do (
    set "EXE_SIZE=%%~zF"
    set "EXE_TIME=%%~tF"
)

echo.
echo ========================================================
echo   SUCCESS! Root MarkdownVision.exe has been updated.
echo   Path : %TARGET_EXE%
echo   Size : !EXE_SIZE! bytes
echo   Time : !EXE_TIME!
echo ========================================================
echo.
if "%NO_PAUSE%"=="0" pause
exit /b 0

:init_msvc
set "VCVARS="
if exist "E:\BuildTools\VC\Auxiliary\Build\vcvars64.bat" set "VCVARS=E:\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
if not defined VCVARS if exist "D:\BuildTools\VC\Auxiliary\Build\vcvars64.bat" set "VCVARS=D:\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
if not defined VCVARS if exist "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" set "VCVARS=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
if not defined VCVARS if exist "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat" set "VCVARS=C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat"
if not defined VCVARS if exist "C:\Program Files\Microsoft Visual Studio\2022\Professional\VC\Auxiliary\Build\vcvars64.bat" set "VCVARS=C:\Program Files\Microsoft Visual Studio\2022\Professional\VC\Auxiliary\Build\vcvars64.bat"
if not defined VCVARS if exist "C:\Program Files\Microsoft Visual Studio\2022\Enterprise\VC\Auxiliary\Build\vcvars64.bat" set "VCVARS=C:\Program Files\Microsoft Visual Studio\2022\Enterprise\VC\Auxiliary\Build\vcvars64.bat"

if not defined VCVARS (
    set "VSWHERE=C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe"
    if exist "!VSWHERE!" (
        for /f "usebackq delims=" %%I in (`"!VSWHERE!" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do (
            if exist "%%I\VC\Auxiliary\Build\vcvars64.bat" set "VCVARS=%%I\VC\Auxiliary\Build\vcvars64.bat"
        )
    )
)

if not defined VCVARS (
    echo [ERROR] Visual Studio C++ Build Tools ^(vcvars64.bat^) not found.
    exit /b 1
)

echo [0/4] Loading MSVC Build Tools: !VCVARS!
call "!VCVARS!" >nul
if errorlevel 1 (
    echo [ERROR] Failed to initialize MSVC environment.
    exit /b 1
)
echo.
exit /b 0

:fail
echo.
echo ========================================================
echo   FAILED! Please check the error output above.
echo ========================================================
echo.
if "%NO_PAUSE%"=="0" pause
exit /b 1