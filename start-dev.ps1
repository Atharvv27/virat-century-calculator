# Starts the FastAPI backend (port 8000) and the Next.js frontend (port 3000) in two new PowerShell windows.
# Usage (from the repo root):  .\start-dev.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"

if (-not (Test-Path (Join-Path $backend ".venv\Scripts\python.exe"))) {
    Write-Host "Backend venv nahi mila. Pehle README ke 'Backend setup' steps follow karein (python -m venv .venv ...)." -ForegroundColor Yellow
    exit 1
}

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$backend'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$frontend'; npm run dev"

Write-Host "Backend:  http://localhost:8000/docs" -ForegroundColor Cyan
Write-Host "Frontend: http://localhost:3000" -ForegroundColor Cyan
Write-Host "Dono windows khul gaye hain. Band karne ke liye dono windows mein Ctrl+C dabayein."
