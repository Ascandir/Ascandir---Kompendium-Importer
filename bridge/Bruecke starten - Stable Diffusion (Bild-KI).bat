@echo off
title Ascandir KI-Bruecke (Stable Diffusion)
rem Stable Diffusion
rem Port und Ziel hier aendern, falls noetig.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Ascandir-KI-Bruecke.ps1" -Port 8091 -Target "http://127.0.0.1:7860"
pause
