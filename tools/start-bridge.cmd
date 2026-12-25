@echo off
rem SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
rem Lets an AI chat on this computer reach Dataspatium: starts db-bridge.ps1 beside this file. Nothing is installed; closing the window stops it.
title Dataspatium
if not exist "%~dp0db-bridge.ps1" (
  echo db-bridge.ps1 must lie in the same folder as this file.
  pause
  exit /b 1
)
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0db-bridge.ps1" -Port 8765 -Chat %*
pause
