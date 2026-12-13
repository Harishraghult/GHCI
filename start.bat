@echo off
rem Starts Saathi at http://localhost:8000 (run the install steps in README.md once first)
cd /d "%~dp0backend"
if not exist .venv\Scripts\python.exe (
  echo First-time setup: creating the virtual environment and installing packages...
  python -m venv .venv || goto :err
  .venv\Scripts\pip install -r requirements.txt || goto :err
)
if not exist .env copy .env.example .env >nul
start "" http://localhost:8000
.venv\Scripts\python -m uvicorn app.main:app --port 8000
goto :eof
:err
echo Setup failed. Is Python 3.10+ installed and on PATH?
pause
