@echo off
title CanopyVision Backend API
color 0A
echo ======================================================================
echo              CANOPYVISION AI — BACKEND SERVER
echo         Flask REST API & Scikit-Learn Machine Learning
echo ======================================================================
echo Localhost Dashboard: http://localhost:5000/
echo Localhost API Root:  http://localhost:5000/api
echo ======================================================================
echo.
cd /d "%~dp0"
python app.py
pause
