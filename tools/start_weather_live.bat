@echo off
rem keep the live weather layer fresh - closes when this window is closed
cd /d "%~dp0"
:loop
py -3 weather_live.py
timeout /t 600 /nobreak >nul
goto loop
