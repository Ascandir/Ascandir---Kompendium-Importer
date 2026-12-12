@echo off
title Ascandir KI-Bruecke (LM Studio)
rem LM Studio
rem Port und Ziel hier aendern, falls noetig.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Ascandir-KI-Bruecke.ps1" -Port 8090 -Target "http://127.0.0.1:1234"
pause
