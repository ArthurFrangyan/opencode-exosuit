@echo off
setlocal
REM Optional: keeps everything of OpenCode and Ollama in ONE folder, for example on a second drive.
REM Put this file into that folder and add the folder to your PATH. It works from any project folder.
if not defined AI_HOME set "AI_HOME=%~dp0"
if "%AI_HOME:~-1%"=="\" set "AI_HOME=%AI_HOME:~0,-1%"

set "OLLAMA_MODELS=%AI_HOME%\models"
set "OLLAMA_FLASH_ATTENTION=1"
set "OLLAMA_KV_CACHE_TYPE=q8_0"
set "OLLAMA_KEEP_ALIVE=5m"

set "XDG_CONFIG_HOME=%AI_HOME%\config"
set "XDG_DATA_HOME=%AI_HOME%\data"
set "XDG_STATE_HOME=%AI_HOME%\state"
set "XDG_CACHE_HOME=%AI_HOME%\cache"
set "EXOSUIT_HOME=%AI_HOME%\exosuit"
REM Do not fetch the list of online models
set "OPENCODE_DISABLE_MODELS_FETCH=1"

REM Start Ollama if it does not run yet, from AI_HOME, so it never blocks your project folder
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing http://127.0.0.1:11434/api/tags -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
    echo Starting Ollama ...
    start "Ollama" /min /D "%AI_HOME%" ollama serve
    timeout /t 3 /nobreak >nul
)
opencode %*
endlocal
