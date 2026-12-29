@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Install Node.js LTS first. & pause & exit /b 1)
if not exist node_modules\ffmpeg-static\ffmpeg.exe goto install
if not exist node_modules\lucide-react\package.json goto install
if not exist node_modules\electron\cli.js goto install
goto launch
:install
call npm ci || (pause & exit /b 1)
:launch
call npm start || pause
