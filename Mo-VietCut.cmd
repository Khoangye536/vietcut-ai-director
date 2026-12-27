@echo off
setlocal
cd /d "%~dp0"
title VietCut Studio - Ctrl+C de dung may chu
where.exe node.exe >nul 2>nul
if errorlevel 1 (
 echo Can cai Node.js 20 tro len tu https://nodejs.org
 pause
 exit /b 1
)
where.exe ffmpeg.exe >nul 2>nul
if errorlevel 1 goto ff
where.exe ffprobe.exe >nul 2>nul
if errorlevel 1 goto ff
echo Dang mo VietCut ... Hay giu cua so nay trong khi dung video.
node.exe boot.js
if errorlevel 1 pause
exit /b
:ff
echo Can FFmpeg va FFprobe trong PATH. Xem HUONG-DAN.txt
pause
exit /b 1
