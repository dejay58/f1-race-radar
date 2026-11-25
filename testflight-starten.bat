@echo off
REM ============================================================
REM  F1 Race Radar - ein Schritt bis TestFlight
REM  Fuehrt die vier noetigen Befehle nacheinander aus.
REM  Voraussetzungen: Node.js 22, Expo-Konto, Apple Developer (99 USD/Jahr)
REM ============================================================
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo FEHLER: Node.js wurde nicht gefunden.
  echo Bitte Node.js 22 LTS installieren: https://nodejs.org/de/download
  pause
  exit /b 1
)

echo.
echo [1/4] Pakete installieren ...
call npm install
if errorlevel 1 goto :fehler

echo.
echo [2/4] Beim Expo-Konto anmelden ...
call npx eas login
if errorlevel 1 goto :fehler

echo.
echo [3/4] App fuer iOS bauen (Expo-Cloud, ca. 20-40 Minuten) ...
call npx eas build --platform ios --profile preview
if errorlevel 1 goto :fehler

echo.
echo [4/4] Build in App Store Connect / TestFlight laden ...
call npx eas submit --platform ios --latest
if errorlevel 1 goto :fehler

echo.
echo FERTIG - jetzt am iPhone die TestFlight-App oeffnen und die Einladung annehmen.
pause
exit /b 0

:fehler
echo.
echo Es ist ein Schritt fehlgeschlagen. Die genaue Meldung steht oberhalb.
echo Anleitung: ANLEITUNG-TESTFLIGHT.md
pause
exit /b 1
