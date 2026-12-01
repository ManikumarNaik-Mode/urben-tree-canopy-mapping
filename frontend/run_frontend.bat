@echo off
title CanopyVision Frontend
echo ===================================================
echo Opening CanopyVision on localhost in default web browser...
echo Localhost Dashboard: http://localhost:5000/
echo ===================================================
cd /d "%~dp0"
start "" "http://localhost:5000/"
