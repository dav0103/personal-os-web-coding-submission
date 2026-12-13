@echo off
setlocal
chcp 65001 >nul
set "PYTHONUTF8=1"
cd /d "%~dp0"
set "workshop_python="
py -3 -c "import sys; raise SystemExit(sys.version_info < (3, 10))" >nul 2>&1
if not errorlevel 1 set "workshop_python=py -3"
if not defined workshop_python (
  python -c "import sys; raise SystemExit(sys.version_info < (3, 10))" >nul 2>&1
  if not errorlevel 1 set "workshop_python=python"
)
if not defined workshop_python (
  echo Python 3.10 or newer is required. See README.md.
  pause
  exit /b 1
)
%workshop_python% verify.py
set "workshop_exit=%errorlevel%"
if not "%workshop_exit%"=="0" goto finished
%workshop_python% -m unittest -v verify_planning verify_inbox verify_security verify_teacher
set "workshop_exit=%errorlevel%"
:finished
if not "%workshop_exit%"=="0" echo The command exited with code %workshop_exit%.
pause
exit /b %workshop_exit%
