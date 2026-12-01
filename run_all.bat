@echo off
title CanopyVision AI — System Launcher
color 0A
echo ======================================================================
echo             CANOPYVISION AI — PROBLEM STATEMENT #77
echo       Urban Tree Canopy Mapping & Green Cover Analyzer System
echo ======================================================================
echo.
cd /d "%~dp0"

echo [1/2] Starting Flask REST API & Scikit-Learn Machine Learning Server...
start "CanopyVision Backend API (Flask :5000)" cmd /k "cd backend && python app.py"

echo Waiting 3 seconds for Backend Server to initialize on port 5000...
timeout /t 3 /nobreak >nul

echo.
echo [2/2] Launching Interactive AI Dashboard on Localhost:
echo       -> http://localhost:5000/
start "" "http://localhost:5000/"

echo.
echo ======================================================================
echo [OK] CanopyVision AI is active and running!
echo   * Web Dashboard:     http://localhost:5000/  (or http://127.0.0.1:5000/)
echo   * Backend REST API:  http://localhost:5000/api
echo ======================================================================
echo Press any key to exit this launcher window...
pause >nul
