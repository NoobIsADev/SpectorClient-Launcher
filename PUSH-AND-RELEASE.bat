@echo off
setlocal DisableDelayedExpansion
echo.
echo ==============================================
echo   SpectorClient - Push + Release to GitHub
echo ==============================================
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\push-and-release.ps1"
set "EXITCODE=%ERRORLEVEL%"
echo.
if not "%EXITCODE%"=="0" (
  echo The release script stopped. Check the last completed step above.
) else (
  echo Finished successfully.
)
echo.
if /i not "%~1"=="--no-pause" pause
exit /b %EXITCODE%
