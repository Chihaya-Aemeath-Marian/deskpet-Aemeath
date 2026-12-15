@echo off
chcp 65001 >nul

REM Optional local override (gitignored): create local-paths.bat with:
REM   set "GPT_SOVITS_DIR=C:\your\path\to\GPT-SoVITS"
if not exist "%GPT_SOVITS_DIR%\api_v2.py" if exist "%~dp0local-paths.bat" call "%~dp0local-paths.bat"

REM Edit this path to your own GPT-SoVITS folder if not using local-paths.bat
if not defined GPT_SOVITS_DIR set "GPT_SOVITS_DIR=C:\path\to\GPT-SoVITS"

if not exist "%GPT_SOVITS_DIR%\api_v2.py" (
  echo [Error] GPT-SoVITS が見つかりません / GPT-SoVITS not found at: %GPT_SOVITS_DIR%
  echo start-gpt-sovits-api.bat 内の "C:\path\to\GPT-SoVITS" をご自身のフォルダパスに変更してください。
  echo Please edit GPT_SOVITS_DIR in start-gpt-sovits-api.bat ^(or create local-paths.bat^) to point to your GPT-SoVITS folder.
  pause
  exit /b 1
)

cd /d "%GPT_SOVITS_DIR%"
echo Starting GPT-SoVITS v2Pro API on http://127.0.0.1:9880 ...
runtime\python.exe api_v2.py -a 127.0.0.1 -p 9880 -c GPT_SoVITS/configs/tts_infer.yaml
pause
