@echo off
chcp 65001 >nul
echo Starting Ollama local LLM server on http://127.0.0.1:11434 ...

where ollama >nul 2>&1
if not errorlevel 1 (
  ollama serve
  pause
  exit /b 0
)

if exist "%LOCALAPPDATA%\Programs\Ollama\ollama.exe" (
  "%LOCALAPPDATA%\Programs\Ollama\ollama.exe" serve
  pause
  exit /b 0
)

echo [Error] Ollama not found. Please install Ollama from https://ollama.com/
pause
exit /b 1
