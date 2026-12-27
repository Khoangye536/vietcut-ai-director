@echo off
setlocal
title VietCut Studio - Xuat du an CapCut
cd /d "%~dp0"
if not exist "draft-render.js" if exist "D:\VietCut\VietCut-Hop-Nhat\draft-render.js" cd /d "D:\VietCut\VietCut-Hop-Nhat"
if not exist "draft-render.js" if exist "%USERPROFILE%\Documents\Codex\2026-12-19\new-chat\VietCut-Hop-Nhat\draft-render.js" cd /d "%USERPROFILE%\Documents\Codex\2026-12-19\new-chat\VietCut-Hop-Nhat"
if not exist "draft-render.js" (
 echo Hay giai nen ca goi VietCut va mo lai tu thu muc vua giai nen.
 pause
 exit /b 1
)
where.exe node.exe >nul 2>nul || goto missing
where.exe ffmpeg.exe >nul 2>nul || goto missing
where.exe ffprobe.exe >nul 2>nul || goto missing
echo Dang mo VietCut. Giu cua so nay trong khi xuat video.
node.exe boot.js --draft
if errorlevel 1 pause
exit /b
:missing
echo Can Node.js 20+, FFmpeg va FFprobe trong PATH.
pause
exit /b 1
