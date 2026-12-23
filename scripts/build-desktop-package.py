#!/usr/bin/env python3
"""
Builds a rock-solid, zero-prerequisite offline desktop ZIP package
at public/assets/downloads/GEM_Construction_Management_Desktop.zip
with:
  - Top-level Unicode-safe "تشغيل.vbs" OUTSIDE the GEM_Construction_App folder
    (immune to cmd.exe OEM codepage / Arabic filename crashes on Windows)
  - GEM_Construction_App/ subfolder containing freshly built dist/,
    self-destructing SW cleanup for localhost/127.0.0.1 cache immunity,
    stale-server auto-replacement on port 4173 via BUILD_STAMP,
    bulletproof launcher.ps1 + START_GEM_APP.bat + local-server.mjs,
    macOS/Linux launcher, and .ico icon.
"""

import datetime
import os
import shutil
import struct
import zipfile

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
DIST_DIR = os.path.join(ROOT_DIR, 'dist')
PUBLIC_DIR = os.path.join(ROOT_DIR, 'public')
OUTPUT_DIR = os.path.join(PUBLIC_DIR, 'assets', 'downloads')
OUTPUT_ZIP = os.path.join(OUTPUT_DIR, 'GEM_Construction_Management_Desktop.zip')
STAGING_DIR = os.path.join(ROOT_DIR, '.desktop_staging')
APP_FOLDER = 'GEM_Construction_App'
BUILD_STAMP = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d_%H%M%S')


def build_ico_from_png(png_path: str) -> bytes:
    """Wraps a 192x192 PNG inside a standard Windows Vista/10/11 .ico container."""
    with open(png_path, 'rb') as f:
        png_data = f.read()
    header = struct.pack('<HHH', 0, 1, 1)
    entry = struct.pack('<BBBBHHII', 0, 0, 0, 0, 1, 32, len(png_data), 22)
    return header + entry + png_data


# Top-level Unicode-safe VBScript launcher placed OUTSIDE GEM_Construction_App/ named "تشغيل.vbs"
# Works identically across Arabic and English Windows locales with zero cmd.exe codepage errors.
ROOT_RUN_VBS = """Option Explicit
Dim fso, sh, rootDir, appDir, ps1
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
rootDir = fso.GetParentFolderName(WScript.ScriptFullName)
appDir = fso.BuildPath(rootDir, "GEM_Construction_App")
ps1 = fso.BuildPath(appDir, "launcher.ps1")
If Not fso.FileExists(ps1) Then
  MsgBox "Please extract the entire ZIP archive first before opening." & vbCrLf & "(Right-click ZIP -> Extract All...)", 48, "GEM Construction Management"
  WScript.Quit 1
End If
sh.CurrentDirectory = appDir
sh.Run "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File " & Chr(34) & ps1 & Chr(34), 0, False
"""


# Pure ASCII silent VBScript inside GEM_Construction_App/
APP_RUN_VBS = """Option Explicit
Dim fso, sh, appDir, ps1
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)
ps1 = fso.BuildPath(appDir, "launcher.ps1")
If Not fso.FileExists(ps1) Then
  MsgBox "Please extract the entire ZIP archive first before opening." & vbCrLf & "(Right-click ZIP -> Extract All...)", 48, "GEM Construction Management"
  WScript.Quit 1
End If
sh.CurrentDirectory = appDir
sh.Run "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File " & Chr(34) & ps1 & Chr(34), 0, False
"""


# Pure ASCII silent launcher inside GEM_Construction_App/ (no cmd.exe Unicode/codepage crash)
START_BAT = r"""@echo off
cd /d "%~dp0"
if not exist "dist\index.html" (
    echo ====================================================================
    echo  ERROR: Files are not extracted yet!
    echo  Please right-click the ZIP file and select "Extract All..." first.
    echo ====================================================================
    pause
    exit /b 1
)
if exist "run-silent.vbs" (
    wscript.exe //nologo "run-silent.vbs"
    exit /b 0
)
start "" /B powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "launcher.ps1"
exit /b 0
"""


CREATE_SHORTCUT_BAT = r"""@echo off
cd /d "%~dp0"
if not exist "dist\index.html" (
    echo Please extract the ZIP folder completely first before creating the shortcut!
    pause
    exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -Command "$dir=(Get-Location).Path; $parent=Split-Path -Parent $dir; $vbs=Join-Path $parent ([char]0x062A+[char]0x0634+[char]0x063A+[char]0x064A+[char]0x0644+'.vbs'); $target=if(Test-Path $vbs){$vbs}else{Join-Path $dir 'START_GEM_APP.bat'}; $wdir=if(Test-Path $vbs){$parent}else{$dir}; $desk=[Environment]::GetFolderPath('Desktop'); $wsh=New-Object -ComObject WScript.Shell; $ar=([char]0x062A+[char]0x0634+[char]0x063A+[char]0x064A+[char]0x0644+' '+[char]0x0627+[char]0x0644+[char]0x0645+[char]0x062A+[char]0x062D+[char]0x0641+' '+[char]0x0627+[char]0x0644+[char]0x0645+[char]0x0635+[char]0x0631+[char]0x064A+' '+[char]0x0627+[char]0x0644+[char]0x0643+[char]0x0628+[char]0x064A+[char]0x0631+'.lnk'); foreach($n in @('GEM Construction Management.lnk',$ar)){ $sc=$wsh.CreateShortcut((Join-Path $desk $n)); $sc.TargetPath=$target; $sc.WorkingDirectory=$wdir; $sc.IconLocation=Join-Path $dir 'gem-app.ico'; $sc.Save(); Write-Host ('Shortcut saved: '+$n) }"
echo.
echo Done!
pause
"""


SELF_DESTRUCT_SW_JS = """// Desktop offline edition does not cache via Service Worker so updates always load immediately.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
        await self.registration.unregister();
        const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clientsList) {
          client.navigate(client.url);
        }
      } catch (e) {}
    })()
  );
});
"""


UNINSTALL_REGISTER_SW_JS = """(function() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function(regs) {
      regs.forEach(function(reg) { reg.unregister(); });
    }).catch(function() {});
  }
  if (window.caches && caches.keys) {
    caches.keys().then(function(keys) {
      keys.forEach(function(k) { caches.delete(k); });
    }).catch(function() {});
  }
})();
"""


LAUNCHER_PS1 = r"""$ErrorActionPreference = 'Continue'

$buildStamp = '__BUILD_STAMP__'
$rootDir = $PSScriptRoot
if (-not $rootDir) { $rootDir = (Get-Location).Path }
$distDir = [System.IO.Path]::GetFullPath((Join-Path $rootDir 'dist'))

try {
  if (-not (Test-Path (Join-Path $distDir 'index.html'))) {
    Write-Host 'ERROR: dist\index.html not found. Please extract the full ZIP folder first.' -ForegroundColor Red
    Read-Host 'Press Enter to exit'
    exit 1
  }

  # 1. Unblock extracted files & always update Desktop shortcuts to point to this folder
  try {
    Get-ChildItem -LiteralPath $rootDir -Recurse -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue
    $parentDir = Split-Path -Parent $rootDir
    $outerVbs = Join-Path $parentDir ([char]0x062A + [char]0x0634 + [char]0x063A + [char]0x064A + [char]0x0644 + '.vbs')
    $targetPath = if (Test-Path $outerVbs) { $outerVbs } else { Join-Path $rootDir 'START_GEM_APP.bat' }
    $targetWork = if (Test-Path $outerVbs) { $parentDir } else { $rootDir }
    $desktop = [Environment]::GetFolderPath('Desktop')
    $wsh = New-Object -ComObject WScript.Shell
    $arLnk = ([char]0x062A + [char]0x0634 + [char]0x063A + [char]0x064A + [char]0x0644 + ' ' + [char]0x0627 + [char]0x0644 + [char]0x0645 + [char]0x062A + [char]0x062D + [char]0x0641 + ' ' + [char]0x0627 + [char]0x0644 + [char]0x0645 + [char]0x0635 + [char]0x0631 + [char]0x064A + ' ' + [char]0x0627 + [char]0x0644 + [char]0x0643 + [char]0x0628 + [char]0x064A + [char]0x0631 + '.lnk')
    foreach ($lnkName in @('GEM Construction Management.lnk', $arLnk)) {
      $sc = $wsh.CreateShortcut((Join-Path $desktop $lnkName))
      $sc.TargetPath = $targetPath
      $sc.WorkingDirectory = $targetWork
      $sc.IconLocation = Join-Path $rootDir 'gem-app.ico'
      $sc.Description = "GEM Construction Management ($buildStamp)"
      $sc.Save()
    }
  } catch {}

  function Get-GemPingResponse([int]$p) {
    $client = $null
    try {
      $client = New-Object System.Net.Sockets.TcpClient
      $ar = $client.BeginConnect('127.0.0.1', $p, $null, $null)
      if (-not $ar.AsyncWaitHandle.WaitOne(250, $false)) { return '' }
      $client.EndConnect($ar)
      $stream = $client.GetStream()
      $stream.ReadTimeout = 500
      $reqBytes = [System.Text.Encoding]::ASCII.GetBytes("GET /__gem_app_ping HTTP/1.1`r`nHost: 127.0.0.1`r`nConnection: close`r`n`r`n")
      $stream.Write($reqBytes, 0, $reqBytes.Length)
      $buf = New-Object byte[] 256
      $read = $stream.Read($buf, 0, $buf.Length)
      if ($read -le 0) { return '' }
      return [System.Text.Encoding]::ASCII.GetString($buf, 0, $read)
    } catch {
      return ''
    } finally {
      if ($client) { try { $client.Close() } catch {} }
    }
  }

  function Open-GemWindow([string]$url) {
    $candidates = @(
      "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
      "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
      "$env:LocalAppData\Microsoft\Edge\Application\msedge.exe",
      "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
      "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
      "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
    )
    foreach ($exe in $candidates) {
      if ($exe -and (Test-Path $exe)) {
        Start-Process -FilePath $exe -ArgumentList @("--app=$url", "--window-size=1360,860")
        return
      }
    }
    Start-Process $url
  }

  # 2. Check if already running; replace older server automatically (including legacy builds without /__gem_app_ping)
  $pingTxt = Get-GemPingResponse 4173
  if ($pingTxt.Contains("GEM-OK:$buildStamp")) {
    Open-GemWindow "http://localhost:4173/?v=$buildStamp"
    exit 0
  } elseif ($pingTxt.Contains('GEM-OK') -or $pingTxt.Contains('GEM Site Manager') -or $pingTxt.Contains('snaglist')) {
    try {
      $conns = Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue
      if ($conns) {
        foreach ($cn in $conns) {
          if ($cn.OwningProcess -gt 4) { Stop-Process -Id $cn.OwningProcess -Force -ErrorAction SilentlyContinue }
        }
      } else {
        $lines = netstat -ano -p tcp | Select-String ':4173\s+.*LISTENING\s+(\d+)'
        foreach ($ln in $lines) {
          $pidVal = $ln.Matches[0].Groups[1].Value
          if ($pidVal -and [int]$pidVal -gt 4) { Stop-Process -Id ([int]$pidVal) -Force -ErrorAction SilentlyContinue }
        }
      }
      Start-Sleep -Milliseconds 350
    } catch {}
  }

  # 3. Prefer Node.js (>= 16) local-server.mjs running silently in background
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCmd) {
    try {
      & $nodeCmd.Source -e "process.exit(parseInt(process.versions.node)>=16?0:1)" 2>$null
      if ($LASTEXITCODE -eq 0) {
        Set-Location $rootDir
        Start-Process -FilePath $nodeCmd.Source -ArgumentList @('local-server.mjs') -WorkingDirectory $rootDir -WindowStyle Hidden
        for ($i = 0; $i -lt 20; $i++) {
          Start-Sleep -Milliseconds 200
          $chk = Get-GemPingResponse 4173
          if ($chk.Contains('GEM-OK')) { exit 0 }
        }
      }
    } catch {}
  }

  # 4. Built-in Zero-Dependency PowerShell HTTP Server fallback (dual-stack localhost + 127.0.0.1)
  $listener = $null
  $boundPort = 0
  for ($p = 4173; $p -le 4199; $p++) {
    $tryListener = $null
    try {
      $tryListener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::IPv6Any, $p)
      $tryListener.Server.DualMode = $true
      $tryListener.Start()
      $listener = $tryListener
      $boundPort = $p
      break
    } catch {
      if ($tryListener) { try { $tryListener.Stop() } catch {} }
      try {
        $tryListener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $p)
        $tryListener.Start()
        $listener = $tryListener
        $boundPort = $p
        break
      } catch {
        if ($tryListener) { try { $tryListener.Stop() } catch {} }
      }
    }
  }

  if (-not $listener) {
    Write-Host 'ERROR: Could not bind any local port between 4173 and 4199.' -ForegroundColor Red
    Read-Host 'Press Enter to exit'
    exit 1
  }

  $appUrl = "http://localhost:$boundPort/?v=$buildStamp"
  Write-Host "============================================================" -ForegroundColor Cyan
  Write-Host " GEM Construction Management System is running! ($buildStamp)" -ForegroundColor Green
  Write-Host " Local URL: $appUrl"
  Write-Host " Keep this minimized window open while using the program."
  Write-Host "============================================================" -ForegroundColor Cyan

  Open-GemWindow $appUrl

  $mimeMap = @{
    '.html'        = 'text/html; charset=utf-8'
    '.js'          = 'application/javascript; charset=utf-8'
    '.mjs'         = 'application/javascript; charset=utf-8'
    '.css'         = 'text/css; charset=utf-8'
    '.json'        = 'application/json; charset=utf-8'
    '.webmanifest' = 'application/manifest+json; charset=utf-8'
    '.svg'         = 'image/svg+xml'
    '.png'         = 'image/png'
    '.jpg'         = 'image/jpeg'
    '.jpeg'        = 'image/jpeg'
    '.jfif'        = 'image/jpeg'
    '.gif'         = 'image/gif'
    '.ico'         = 'image/x-icon'
    '.webp'        = 'image/webp'
    '.woff'        = 'font/woff'
    '.woff2'       = 'font/woff2'
    '.pdf'         = 'application/pdf'
    '.txt'         = 'text/plain; charset=utf-8'
  }

  function Send-HttpResponse($stream, [int]$statusCode, [string]$statusText, [string]$contentType, [byte[]]$body, [string]$extraHeaders = '') {
    $header = "HTTP/1.1 $statusCode $statusText`r`nContent-Type: $contentType`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store, no-cache, must-revalidate, max-age=0`r`nPragma: no-cache`r`nExpires: 0`r`n${extraHeaders}Connection: close`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($body.Length -gt 0) {
      $stream.Write($body, 0, $body.Length)
    }
  }

  try {
    while ($true) {
      $client = $listener.AcceptTcpClient()
      try {
        $client.ReceiveTimeout = 2000
        $client.SendTimeout = 5000
        $stream = $client.GetStream()

        $buffer = New-Object byte[] 16384
        $totalRead = 0
        $headerEnd = -1
        while ($totalRead -lt $buffer.Length) {
          $n = $stream.Read($buffer, $totalRead, $buffer.Length - $totalRead)
          if ($n -le 0) { break }
          $totalRead += $n
          $soFar = [System.Text.Encoding]::ASCII.GetString($buffer, 0, $totalRead)
          $headerEnd = $soFar.IndexOf("`r`n`r`n")
          if ($headerEnd -ge 0) { break }
        }

        if ($totalRead -le 0) { continue }
        $rawReq = [System.Text.Encoding]::UTF8.GetString($buffer, 0, $totalRead)
        $lines = $rawReq.Split("`n")
        if ($lines.Length -eq 0) { continue }
        $parts = $lines[0].Trim().Split(' ')
        if ($parts.Length -lt 2) { continue }

        $method = $parts[0].ToUpperInvariant()
        $rawTarget = $parts[1]
        $qIdx = $rawTarget.IndexOf('?')
        $queryStr = if ($qIdx -ge 0) { $rawTarget.Substring($qIdx + 1) } else { '' }
        $reqTarget = if ($qIdx -ge 0) { $rawTarget.Substring(0, $qIdx) } else { $rawTarget }
        $urlPath = [System.Uri]::UnescapeDataString($reqTarget)

        if ($urlPath -eq '/__gem_app_ping') {
          Send-HttpResponse $stream 200 'OK' 'text/plain; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes("GEM-OK:$buildStamp"))
          continue
        }

        if ($urlPath -eq '/api/health') {
          $json = '{"status":"healthy","mode":"desktop-offline","build":"' + $buildStamp + '","geminiConfigured":false}'
          Send-HttpResponse $stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($json))
          continue
        }

        if ($urlPath.StartsWith('/api/sql/')) {
          $sqlOff = '{"error":"SQL_BACKEND_UNAVAILABLE","offlineDesktop":true}'
          Send-HttpResponse $stream 404 'Not Found' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($sqlOff))
          continue
        }

        if ($method -eq 'POST' -and $urlPath -eq '/api/gemini/assist') {
          $fallbackJson = '{"success":true,"fallback":true,"result":"Offline mode active: standard engineering template applied."}'
          Send-HttpResponse $stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($fallbackJson))
          continue
        }

        if ($method -eq 'POST' -and $urlPath -eq '/api/gemini/transcribe') {
          $txJson = '{"success":false,"code":"OFFLINE_DESKTOP","message":"Voice transcription requires online server with GEMINI_API_KEY."}'
          Send-HttpResponse $stream 503 'Service Unavailable' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($txJson))
          continue
        }

        if ($urlPath -eq '/api/whatsapp/inbox') {
          $waJson = '{"success":true,"count":0,"items":[]}'
          Send-HttpResponse $stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($waJson))
          continue
        }

        if ($urlPath -eq '/api/whatsapp/status') {
          $waStatusJson = '{"success":true,"offlineDesktop":true,"webhookPath":"/api/whatsapp/webhook","verifyTokenConfigured":false,"appSecretConfigured":false,"accessTokenConfigured":false,"aiConfigured":false,"graphApiVersion":"v21.0"}'
          Send-HttpResponse $stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($waStatusJson))
          continue
        }

        if ($method -eq 'POST' -and $urlPath -eq '/api/gemini/search-parse') {
          $spJson = '{"success":false,"code":"OFFLINE_DESKTOP"}'
          Send-HttpResponse $stream 503 'Service Unavailable' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($spJson))
          continue
        }

        $allowedMedia = @{ '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.png'='image/png'; '.webp'='image/webp'; '.jfif'='image/jpeg'; '.ogg'='audio/ogg'; '.opus'='audio/ogg'; '.m4a'='audio/mp4'; '.mp3'='audio/mpeg'; '.wav'='audio/wav' }

        if ($urlPath -eq '/api/whatsapp/local-downloads') {
          $dlDir = Join-Path ([Environment]::GetFolderPath('UserProfile')) 'Downloads'
          if (Test-Path $dlDir) {
            $cutoff = (Get-Date).AddHours(-48)
            $items = @()
            Get-ChildItem -LiteralPath $dlDir -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $cutoff -and $_.Length -gt 0 -and $_.Length -lt 18874368 } | Sort-Object LastWriteTime | ForEach-Object {
              $ext = $_.Extension.ToLowerInvariant()
              if ($allowedMedia.ContainsKey($ext)) {
                $kind = if ($ext -in @('.ogg','.opus','.m4a','.mp3','.wav')) { 'audio' } else { 'image' }
                $items += @{ name=$_.Name; size=$_.Length; mtimeMs=[long](([DateTimeOffset]$_.LastWriteTimeUtc).ToUnixTimeMilliseconds()); kind=$kind; mimeType=$allowedMedia[$ext] }
              }
            }
            $payload = @{ available=$true; folder=$dlDir; files=$items } | ConvertTo-Json -Depth 4 -Compress
            Send-HttpResponse $stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($payload))
          } else {
            Send-HttpResponse $stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('{"available":false,"files":[]}'))
          }
          continue
        }

        if ($urlPath -eq '/api/whatsapp/local-download-file') {
          $dlDir = [System.IO.Path]::GetFullPath((Join-Path ([Environment]::GetFolderPath('UserProfile')) 'Downloads'))
          $fname = ''
          foreach ($pair in $queryStr.Split('&')) {
            if ($pair.StartsWith('name=')) {
              $fname = [System.IO.Path]::GetFileName([System.Uri]::UnescapeDataString($pair.Substring(5).Replace('+', ' ')))
              break
            }
          }
          $fullPath = if ($fname) { [System.IO.Path]::GetFullPath((Join-Path $dlDir $fname)) } else { '' }
          $ext = if ($fname) { [System.IO.Path]::GetExtension($fname).ToLowerInvariant() } else { '' }
          if (-not $fname -or -not $allowedMedia.ContainsKey($ext) -or -not $fullPath.StartsWith($dlDir, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $fullPath -PathType Leaf)) {
            Send-HttpResponse $stream 404 'Not Found' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('{"error":"Not found"}'))
            continue
          }
          $mime = $allowedMedia[$ext]
          $kind = if ($ext -in @('.ogg','.opus','.m4a','.mp3','.wav')) { 'audio' } else { 'image' }
          $rawBytes = [System.IO.File]::ReadAllBytes($fullPath)
          $b64 = [System.Convert]::ToBase64String($rawBytes)
          $respObj = @{ name=$fname; kind=$kind; mimeType=$mime; dataUrl="data:${mime};base64,${b64}" } | ConvertTo-Json -Compress
          Send-HttpResponse $stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($respObj))
          continue
        }

        if ($urlPath.StartsWith('/api/', [System.StringComparison]::OrdinalIgnoreCase)) {
          $errObj = '{"ok":false,"error":"offline_desktop_mode"}'
          Send-HttpResponse $stream 404 'Not Found' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($errObj))
          continue
        }

        $relPath = $urlPath.TrimStart('/').Replace('/', '\')
        if ([string]::IsNullOrWhiteSpace($relPath)) { $relPath = 'index.html' }

        $candidate = [System.IO.Path]::GetFullPath((Join-Path $distDir $relPath))
        if (-not $candidate.StartsWith($distDir, [System.StringComparison]::OrdinalIgnoreCase)) {
          Send-HttpResponse $stream 403 'Forbidden' 'text/plain' ([System.Text.Encoding]::ASCII.GetBytes('Forbidden'))
          continue
        }

        if ((Test-Path $candidate -PathType Container)) {
          $candidate = Join-Path $candidate 'index.html'
        }

        if (-not (Test-Path $candidate -PathType Leaf)) {
          $extCheck = [System.IO.Path]::GetExtension($candidate)
          if ([string]::IsNullOrEmpty($extCheck)) {
            $candidate = Join-Path $distDir 'index.html'
          }
        }

        if (-not (Test-Path $candidate -PathType Leaf)) {
          Send-HttpResponse $stream 404 'Not Found' 'text/plain' ([System.Text.Encoding]::ASCII.GetBytes('Not Found'))
          continue
        }

        $ext = [System.IO.Path]::GetExtension($candidate).ToLowerInvariant()
        $ctype = if ($mimeMap.ContainsKey($ext)) { $mimeMap[$ext] } else { 'application/octet-stream' }
        $extra = if ($ext -eq '.html') { "Clear-Site-Data: `"cache`"`r`n" } else { '' }
        $fileBytes = [System.IO.File]::ReadAllBytes($candidate)
        Send-HttpResponse $stream 200 'OK' $ctype $fileBytes $extra
      } catch {
        # Ignore aborted client connections
      } finally {
        if ($client) { try { $client.Close() } catch {} }
      }
    }
  } finally {
    if ($listener) { try { $listener.Stop() } catch {} }
  }
} catch {
  Write-Host ("ERROR: " + $_) -ForegroundColor Red
  Read-Host 'Press Enter to exit'
  exit 1
}
"""


LOCAL_SERVER_MJS = r"""import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn, execSync } from 'child_process';

const BUILD_STAMP = '__BUILD_STAMP__';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
};

function getPingResponse(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/__gem_app_ping`, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve(data.trim()));
    });
    req.on('error', () => resolve(''));
    req.setTimeout(400, () => {
      req.destroy();
      resolve('');
    });
  });
}

function stopStaleServerOnPort(port) {
  try {
    if (process.platform === 'win32') {
      execSync(
        `powershell -NoProfile -ExecutionPolicy Bypass -Command "$conns = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue; if ($conns) { foreach ($c in $conns) { if ($c.OwningProcess -gt 4 -and $c.OwningProcess -ne ${process.pid}) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue } } }"`,
        { stdio: 'ignore' }
      );
    } else {
      execSync(`lsof -ti tcp:${port} | xargs -r kill -9`, { stdio: 'ignore' });
    }
  } catch {
    // ignore if port freed or insufficient permission
  }
}

function openBrowserAppWindow(url) {
  if (process.platform === 'win32') {
    const candidates = [
      `${process.env['ProgramFiles(x86)'] || ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${process.env.ProgramFiles || ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${process.env.LocalAppData || ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${process.env.ProgramFiles || ''}\\Google\\Chrome\\Application\\chrome.exe`,
      `${process.env['ProgramFiles(x86)'] || ''}\\Google\\Chrome\\Application\\chrome.exe`,
      `${process.env.LocalAppData || ''}\\Google\\Chrome\\Application\\chrome.exe`,
    ];
    const exe = candidates.find((p) => p && fs.existsSync(p));
    if (exe) {
      spawn(exe, [`--app=${url}`, '--window-size=1360,860'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      return;
    }
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

function cleanOfflineFormalArabic(raw) {
  const txt = String(raw || '')
    .replace(/(?:^|\s)(?:البند الفرعي|البند|التخصص|المنطقة|المكان|القطاع|شرح الملاحظة|الملاحظة|الوصف)\s*[:：]?\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!txt) {
    return 'لوحظ عدم مطابقة التنفيذ للمواصفات القياسية والرسومات التنفيذية المعتمدة، ويلزم تلافي الملاحظة فوراً وإعادة الفحص طبقاً لاشتراطات استشاري المشروع.';
  }
  if (txt.includes('المواصفات') || txt.includes('المعتمد')) return txt;
  return `${txt} — يلزم التلافي ومطابقة التنفيذ للرسومات التنفيذية المعتمدة وإعادة الفحص.`;
}

function classifyOfflineFieldNote(text, context) {
  const raw = String(text || '').trim();
  const lower = raw.toLowerCase();
  let disciplineId = 'arch';
  let disciplineCode = 'ARC';
  let subDiscipline = 'رخام وتريستا';

  if (/(مدني|طرق|أسفلت|خرسانة|بنية|بردورة|انترلوك|civil|road|asphalt|concrete)/.test(lower)) {
    disciplineId = 'civ';
    disciplineCode = 'CIV';
    subDiscipline = 'أرصفة وطرق';
  } else if (/(ميكانيكا|سباكة|ري|حريق|تكييف|مضخ|نافور|mep|mech|plumb|hvac|pipe)/.test(lower)) {
    disciplineId = 'mech';
    disciplineCode = 'MEC';
    subDiscipline = 'شبكات مياه وري';
  } else if (/(كهرب|إنارة|كشاف|كابل|لوحة|elec|light|cable|panel)/.test(lower)) {
    disciplineId = 'elec';
    disciplineCode = 'ELE';
    subDiscipline = 'إنارة خارجية';
  } else if (/(زراع|لاندسكيب|نخيل|شجر|نجيل|land|plant|palm|tree)/.test(lower)) {
    disciplineId = 'land';
    disciplineCode = 'LAN';
    subDiscipline = 'نخيل وأشجار';
  } else if (/(إنشائي|حديد|مظل|ستيل|هيكل|struct|steel|rebar|beam)/.test(lower)) {
    disciplineId = 'struct';
    disciplineCode = 'STR';
    subDiscipline = 'هياكل معدنية';
  } else if (/(ستانلس|درابزين|stainless)/.test(lower)) {
    subDiscipline = 'ستانلس ستيل';
  } else if (/(زجاج|ألومنيوم|واجهة|glass|aluminum)/.test(lower)) {
    subDiscipline = 'ألومنيوم وزجاج';
  } else if (/(دهان|طلاء|paint)/.test(lower)) {
    subDiscipline = 'دهانات';
  } else if (/(فاصل|تمدد|joint|sealant)/.test(lower)) {
    subDiscipline = 'فواصل تمدد';
  }

  let locationZone = 'Piazza';
  const zones = Array.isArray(context?.zones) ? context.zones : [];
  if (/(بيتاز|بياتز|بيازا|piazza|ساحة)/.test(lower)) locationZone = 'Piazza';
  else if (/(recreation|ترفيهي)/.test(lower)) locationZone = 'Recreation Garden';
  else if (/(sculpture|منحوتات)/.test(lower)) locationZone = 'Sculpture Garden';
  else if (/(ticketing|تذاكر|d13)/.test(lower)) locationZone = 'Ticketing Piazza D13';
  else if (/(atrium|أتريوم|بهو)/.test(lower)) locationZone = 'Atrium';
  else if (/(parking|بارك|موقف)/.test(lower)) locationZone = 'Parking';
  else if (zones.length > 0) {
    const foundZone = zones.find((z) => lower.includes(String(z).toLowerCase()));
    if (foundZone) locationZone = String(foundZone);
  }

  const formalDescription = cleanOfflineFormalArabic(raw);
  const title = formalDescription.replace(/[.!?؟]+$/, '').slice(0, 60).trim() || 'ملاحظة ميدانية';
  return { title, formalDescription, disciplineId, disciplineCode, subDiscipline, locationZone };
}

function handleOfflineAssist(req, res) {
  let raw = '';
  req.on('data', (chunk) => (raw += chunk));
  req.on('end', () => {
    let body = {};
    try { body = JSON.parse(raw || '{}'); } catch {}
    const action = body.action || body.task || 'enhance';
    const text = (body.text || body.prompt || '').trim();
    const context = body.context || {};
    let result = cleanOfflineFormalArabic(text);
    if (action === 'format_formal' || action === 'enhance' || action === 'polish') {
      result = cleanOfflineFormalArabic(text);
    } else if (action === 'translate') {
      result = /[\u0600-\u06FF]/.test(text)
        ? `Consultant Site Observation: ${text} — Requires rectification & re-inspection per approved drawings.`
        : `ملاحظة موقع استشارية: ${text} — يلزم التلافي وإعادة الفحص طبقاً للمخططات المعتمدة.`;
    } else if (action === 'progress_summary') {
      result = 'شهد موقع مشروع المتحف المصري الكبير اليوم متابعة ميدانية مكثفة لأعمال التشطيبات والموقع العام عبر قطاعات العمل الرئيسية (Piazza / Recreation Garden / Sculpture Garden)، حيث تواصلت أعمال تركيب الرخام والتكسيات الحجرية، واستكمال تمديدات شبكات الري والإنارة الديكورية وأعمال اللاندسكيب والنخيل وفق المخططات التنفيذية المعتمدة، مع التشديد على استيفاء الملاحظات الفنية وتقديم طلبات الفحص الهندسية (WIR) فور الانتهاء من كل مرحلة.';
    } else if (action === 'root_cause') {
      result = '• مراجعة استقامة ومناسيب التنفيذ والتثبيت الميكانيكي.\n• إزالة الجزء غير المطابق وإعادة التنفيذ طبقاً للرسومات التنفيذية المعتمدة.';
    } else if (action === 'alternatives') {
      result = '1. يُلاحظ استمرار تنفيذ الأعمال بوتيرة منخفضة مع وجود ملاحظات فنية تستوجب المعالجة الفورية وفقاً للرسومات التنفيذية المعتمدة.\n2. بالمعاينة الميدانية تبين عدم اكتمال التشطيبات النهائية وتدني معدلات الإنجاز، مما يستلزم تكثيف العمالة وتلافي الملاحظات.\n3. نُهيب بالمقاول سرعة معالجة الملاحظات الفنية المرصودة وتقديم طلبات الفحص اللازمة (WIR) لضمان الالتزام بالبرنامج الزمني.';
    } else if (action === 'report_review') {
      result = '✅ نتائج المراجعة اللغوية والهندسية للتقرير:\n• تصحيح الأخطاء الإملائية الشائعة: (البداء ← البدء)، (الشارئح ← الشرائح)، (يتك ← يتم)، (الكبالت ← الكابلات)، (الصداء ← الصدأ).\n• التوصية الهندسية: التأكد من إرفاق أرقام طلبات الفحص (WIR) ومناسيب الضبط (Levels) في كل بند.';
    } else if (action === 'letter_review' || action === 'letter_draft') {
      result = 'With reference to the above-mentioned subject and approved drawings, the Contractor is hereby instructed to rectify all highlighted remarks and submit updated Inspection Requests (IR) without further delay.';
    } else if (action === 'whatsapp_classify' || action === 'voice_structure') {
      const cls = classifyOfflineFieldNote(text, context);
      result = JSON.stringify({
        title: cls.title,
        summary: cls.formalDescription,
        formalDescription: cls.formalDescription,
        disciplineId: cls.disciplineId,
        disciplineCode: cls.disciplineCode,
        subDiscipline: cls.subDiscipline,
        locationZone: cls.locationZone,
        targetModule: 'snaglist'
      });
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ success: true, fallback: true, result }));
  });
}

function probeLocalOllamaDesktop() {
  return new Promise((resolve) => {
    const req = http.get('http://127.0.0.1:11434/api/tags', (resp) => {
      let body = '';
      resp.on('data', (chunk) => (body += chunk));
      resp.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const models = Array.isArray(parsed.models) ? parsed.models : [];
          resolve({ live: resp.statusCode === 200, models });
        } catch {
          resolve({ live: false, models: [] });
        }
      });
    });
    req.on('error', () => resolve({ live: false, models: [] }));
    req.setTimeout(450, () => {
      req.destroy();
      resolve({ live: false, models: [] });
    });
  });
}

function handleOfflineAiCommand(req, res) {
  let raw = '';
  req.on('data', (chunk) => (raw += chunk));
  req.on('end', async () => {
    let body = {};
    try { body = JSON.parse(raw || '{}'); } catch {}
    const provider = String(body.provider || 'auto');
    const command = String(body.command || body.text || '').trim();
    const language = body.language === 'en' ? 'en' : 'ar';

    if (command && (provider === 'ollama' || provider === 'auto')) {
      const probe = await probeLocalOllamaDesktop();
      if (probe.live) {
        const modelName = (probe.models[0] && probe.models[0].name) || 'qwen2.5:7b';
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 12000);
          const aiResp = await fetch('http://127.0.0.1:11434/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              model: modelName,
              messages: [
                {
                  role: 'system',
                  content: 'You are a Senior Construction Consultant Engineer inside GEM Site Manager. Respond concisely in ' + (language === 'en' ? 'English' : 'Arabic') + '.',
                },
                { role: 'user', content: command },
              ],
            }),
          });
          clearTimeout(timer);
          if (aiResp.ok) {
            const data = await aiResp.json();
            const reply = String((data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '').trim();
            if (reply) {
              res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({
                success: true,
                providerUsed: 'ollama',
                modelUsed: modelName,
                failoverOccurred: false,
                reply,
                actions: [],
              }));
              return;
            }
          }
        } catch {
          // fall through to built-in deterministic resolver on client
        }
      }
    }

    res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      success: false,
      useLocalDeterministic: true,
      code: 'OFFLINE_DESKTOP',
      message: language === 'en' ? 'Using built-in offline engineering engine.' : 'يتم التنفيذ عبر المحرك الهندسي الداخلي.',
    }));
  });
}

function createStaticServer() {
  return http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];
    let urlPath = '/';
    try { urlPath = decodeURIComponent(reqUrl); } catch { urlPath = reqUrl; }

    if (urlPath === '/__gem_app_ping') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`GEM-OK:${BUILD_STAMP}`);
      return;
    }

    if (urlPath === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ status: 'healthy', mode: 'desktop-offline', build: BUILD_STAMP, geminiConfigured: false }));
      return;
    }

    if (urlPath.startsWith('/api/sql/')) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'SQL_BACKEND_UNAVAILABLE', offlineDesktop: true }));
      return;
    }

    if (req.method === 'GET' && urlPath === '/api/ai/providers') {
      probeLocalOllamaDesktop().then((probe) => {
        const activeModel = (probe.models[0] && probe.models[0].name) || 'qwen2.5:7b';
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({
          ok: true,
          offlineDesktop: true,
          providers: [
            { id: 'auto', nameAr: 'التبديل التلقائي الذكي (المحرك الداخلي + Ollama المحلي)', nameEn: 'Smart Auto-Failover (Offline + Local Ollama)', tier: 'auto', configured: true, defaultModel: probe.live ? activeModel : 'gem-deterministic-v2', notesAr: 'يعمل مباشرة دون إنترنت أو مفاتيح', notesEn: 'Works locally without keys' },
            { id: 'ollama', nameAr: 'Ollama محلي 100% على جهازك (مجاني بلا حدود وبدون نت)', nameEn: 'Ollama Local AI (100% Free & Offline)', tier: 'local', configured: probe.live, defaultModel: activeModel, notesAr: 'يتصل تلقائياً عند تشغيل Ollama على المنفذ 11434', notesEn: 'Auto-detected on port 11434' },
            { id: 'offline', nameAr: 'المحرك الهندسي الداخلي (يعمل دائماً بدون نت أو توكنز)', nameEn: 'Built-in Offline Engineering Engine (Always Ready)', tier: 'offline', configured: true, defaultModel: 'gem-deterministic-v2', notesAr: 'تعديل الجداول والتقارير والخطابات دون نت', notesEn: 'Always-ready offline engine' },
            { id: 'gemini', nameAr: 'Gemini 3.1 Flash Lite (يتطلب تشغيل النسخة السحابية)', nameEn: 'Gemini 3.1 Flash Lite (Cloud Server)', tier: 'free', configured: false, defaultModel: 'gemini-3.1-flash-lite', notesAr: 'يعمل في النسخة السحابية المتصلة بالخادم', notesEn: 'Available in online server mode' },
            { id: 'gemini_hydrogen', nameAr: 'Gemini 4 Hydrogen (يتطلب تشغيل النسخة السحابية)', nameEn: 'Gemini 4 Hydrogen (Cloud Server)', tier: 'free', configured: false, defaultModel: 'gemini-4-hydrogen', notesAr: 'يعمل في النسخة السحابية المتصلة بالخادم', notesEn: 'Available in online server mode' },
            { id: 'gemini_fidic', nameAr: 'خبير العقود وخطابات FIDIC (يتطلب تشغيل النسخة السحابية)', nameEn: 'FIDIC Specialist (Cloud Server)', tier: 'free', configured: false, defaultModel: 'gemini-4-hydrogen', notesAr: 'يعمل في النسخة السحابية المتصلة بالخادم', notesEn: 'Available in online server mode' },
            { id: 'gemini_vision', nameAr: 'فاحص صور العيوب بالموقع Vision AI (يتطلب تشغيل النسخة السحابية)', nameEn: 'Vision AI Inspector (Cloud Server)', tier: 'free', configured: false, defaultModel: 'gemini-3.1-flash-lite', notesAr: 'يعمل في النسخة السحابية المتصلة بالخادم', notesEn: 'Available in online server mode' },
          ],
        }));
      });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/ai/command') {
      handleOfflineAiCommand(req, res);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/ai/analyze-photo') {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        success: false,
        code: 'OFFLINE_DESKTOP',
        message: 'فحص الصور بالذكاء الاصطناعي Vision AI يتطلب فتح نسخة الخادم المتصل بالإنترنت (أو تفعيل خادم الذكاء).',
      }));
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/gemini/assist') {
      handleOfflineAssist(req, res);
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/gemini/transcribe') {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, code: 'OFFLINE_DESKTOP', message: 'Voice transcription requires online Gemini API mode.' }));
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/gemini/search-parse') {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, code: 'OFFLINE_DESKTOP' }));
      return;
    }

    if (urlPath === '/api/whatsapp/inbox') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ success: true, count: 0, items: [] }));
      return;
    }

    if (urlPath === '/api/whatsapp/status') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({
        success: true,
        offlineDesktop: true,
        webhookPath: '/api/whatsapp/webhook',
        verifyTokenConfigured: false,
        appSecretConfigured: false,
        accessTokenConfigured: false,
        aiConfigured: false,
        graphApiVersion: 'v21.0'
      }));
      return;
    }

    const LOCAL_MEDIA_MIME = {
      '.jpg': { kind: 'image', mime: 'image/jpeg' },
      '.jpeg': { kind: 'image', mime: 'image/jpeg' },
      '.png': { kind: 'image', mime: 'image/png' },
      '.webp': { kind: 'image', mime: 'image/webp' },
      '.jfif': { kind: 'image', mime: 'image/jpeg' },
      '.ogg': { kind: 'audio', mime: 'audio/ogg' },
      '.opus': { kind: 'audio', mime: 'audio/ogg' },
      '.m4a': { kind: 'audio', mime: 'audio/mp4' },
      '.mp3': { kind: 'audio', mime: 'audio/mpeg' },
      '.wav': { kind: 'audio', mime: 'audio/wav' },
    };

    if (urlPath === '/api/whatsapp/local-downloads') {
      const dlDir = path.join(os.homedir(), 'Downloads');
      try {
        if (!fs.existsSync(dlDir)) {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify({ available: false, files: [] }));
          return;
        }
        const cutoffMs = Date.now() - 48 * 3600 * 1000;
        const files = [];
        for (const ent of fs.readdirSync(dlDir, { withFileTypes: true })) {
          if (!ent.isFile()) continue;
          const ext = path.extname(ent.name).toLowerCase();
          const info = LOCAL_MEDIA_MIME[ext];
          if (!info) continue;
          const st = fs.statSync(path.join(dlDir, ent.name));
          if (st.size <= 0 || st.size > 18 * 1024 * 1024 || st.mtimeMs < cutoffMs) continue;
          files.push({
            name: ent.name,
            size: st.size,
            mtimeMs: Math.round(st.mtimeMs),
            kind: info.kind,
            mimeType: info.mime,
          });
        }
        files.sort((a, b) => a.mtimeMs - b.mtimeMs);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ available: true, folder: dlDir, files }));
      } catch {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ available: false, files: [] }));
      }
      return;
    }

    if (urlPath === '/api/whatsapp/local-download-file') {
      const dlDir = path.join(os.homedir(), 'Downloads');
      const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const fname = path.basename(parsedUrl.searchParams.get('name') || '');
      const fullPath = path.resolve(dlDir, fname);
      const ext = path.extname(fname).toLowerCase();
      const info = LOCAL_MEDIA_MIME[ext];
      if (!fname || !info || !fullPath.startsWith(dlDir) || !fs.existsSync(fullPath)) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Not found' }));
        return;
      }
      const buf = fs.readFileSync(fullPath);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({
        name: fname,
        kind: info.kind,
        mimeType: info.mime,
        dataUrl: `data:${info.mime};base64,${buf.toString('base64')}`,
      }));
      return;
    }

    if (urlPath.startsWith('/api/')) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'offline_desktop_mode' }));
      return;
    }

    const rel = urlPath.replace(/^\/+/, '');
    let filePath = path.resolve(DIST_DIR, rel || 'index.html');
    if (!filePath.startsWith(DIST_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    if (!fs.existsSync(filePath)) {
      if (!path.extname(filePath)) {
        filePath = path.join(DIST_DIR, 'index.html');
      } else {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0',
    };
    if (ext === '.html') {
      headers['Clear-Site-Data'] = '"cache"';
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
}

async function start() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.error('dist/index.html missing!');
    process.exit(1);
  }

  const existingPing = await getPingResponse(4173);
  if (existingPing === `GEM-OK:${BUILD_STAMP}`) {
    const url = `http://localhost:4173/?v=${BUILD_STAMP}`;
    console.log(`GEM App (${BUILD_STAMP}) is already running at ${url}. Opening window...`);
    openBrowserAppWindow(url);
    process.exit(0);
  } else if (existingPing.startsWith('GEM-OK') || existingPing.includes('GEM Site Manager') || existingPing.includes('snaglist')) {
    console.log('Replacing older running desktop server on port 4173 with latest build...');
    stopStaleServerOnPort(4173);
    await new Promise((r) => setTimeout(r, 350));
  }

  for (let port = 4173; port <= 4199; port++) {
    const started = await new Promise((resolve) => {
      const server = createStaticServer();
      server.once('error', () => resolve(false));
      server.listen(port, () => {
        const url = `http://localhost:${port}/?v=${BUILD_STAMP}`;
        console.log('============================================================');
        console.log(` GEM Construction Management System (${BUILD_STAMP}) running!`);
        console.log(` Local URL: ${url}`);
        console.log(' Keep this minimized window open while using the program.');
        console.log('============================================================');
        if (!process.env.GEM_NO_OPEN) {
          openBrowserAppWindow(url);
        }
        resolve(true);
      });
    });
    if (started) return;
  }

  console.error('No available port between 4173 and 4199.');
  process.exit(1);
}

start();
"""


START_MAC_LINUX_SH = """#!/usr/bin/env bash
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

if [ ! -f "dist/index.html" ]; then
  echo "ERROR: Please extract the full ZIP archive first!"
  exit 1
fi

if command -v node >/dev/null 2>&1; then
  node local-server.mjs
  exit 0
fi

if command -v python3 >/dev/null 2>&1; then
  URL="http://localhost:4173/?v=__BUILD_STAMP__"
  (sleep 1 && (open "$URL" 2>/dev/null || xdg-open "$URL" 2>/dev/null || true)) &
  python3 -m http.server 4173 --directory dist --bind localhost
  exit 0
fi

echo "Please install Node.js or Python 3 to run on macOS/Linux."
exit 1
"""


README_TXT = f"""========================================================================
  GEM Construction Management System - Final Offline Desktop Edition
  منظومة إدارة تنفيذ المتحف المصري الكبير - النسخة النهائية للكمبيوتر
  Build Stamp: {BUILD_STAMP}
========================================================================

[العربية - طريقة التشغيل السهلة]
1. اضغط كليك يمين على الملف المضغوط (.zip) واختر "استخراج الكل" (Extract All).
   (مهم جداً: لا تقم بتشغيل الملفات من داخل النافذة المضغوطة قبل فك الضغط).
2. بعد فك الضغط ستجد أيقونة خارج المجلد باسم:
      تشغيل   (تشغيل.vbs)
   اضغط عليها مرتين ليعمل البرنامج فوراً في نافذة مستقلة مع تحديث الكاش
   تلقائياً وإغلاق أي نسخة قديمة كانت تعمل في الخلفية!
3. كما يمكنك التشغيل أيضاً من داخل المجلد عبر: START_GEM_APP.bat

------------------------------------------------------------------------

[English - Quick Start]
1. Right-click the downloaded ZIP file and choose "Extract All...".
2. Double-click "تشغيل.vbs" right outside the GEM_Construction_App folder
   (or GEM_Construction_App\\START_GEM_APP.bat).
3. Works 100% offline with zero prerequisites on Windows 10/11.
========================================================================
"""


def main():
    if not os.path.exists(os.path.join(DIST_DIR, 'index.html')):
        raise RuntimeError('dist/index.html does not exist! Run npm run build first.')

    os.makedirs(OUTPUT_DIR, exist_ok=True)
    if os.path.exists(STAGING_DIR):
        shutil.rmtree(STAGING_DIR)
    app_root = os.path.join(STAGING_DIR, APP_FOLDER)
    os.makedirs(app_root, exist_ok=True)

    def ignore_filter(directory, contents):
        ignored = set()
        rel = os.path.relpath(directory, DIST_DIR).replace('\\', '/')
        for item in contents:
            low = item.lower()
            if rel == 'assets' and item == 'downloads':
                ignored.add(item)
            elif rel == 'assets/aistudio' and (
                low.endswith(('.pdf', '.html', '.md', '.tsx', '.json'))
                or low.startswith(('1_', '3af9a1c2', 'capture_', 'whatsapp_image_', '____________', 'paste_', 'tt_'))
            ):
                ignored.add(item)
        return ignored

    staged_dist = os.path.join(app_root, 'dist')
    shutil.copytree(DIST_DIR, staged_dist, ignore=ignore_filter)

    # Replace Workbox SW inside desktop dist/ with self-destructing SW cleanup
    with open(os.path.join(staged_dist, 'sw.js'), 'wb') as f:
        f.write(SELF_DESTRUCT_SW_JS.encode('utf-8'))
    with open(os.path.join(staged_dist, 'registerSW.js'), 'wb') as f:
        f.write(UNINSTALL_REGISTER_SW_JS.encode('utf-8'))

    png_icon = os.path.join(PUBLIC_DIR, 'pwa-192x192.png')
    if os.path.exists(png_icon):
        with open(os.path.join(app_root, 'gem-app.ico'), 'wb') as f:
            f.write(build_ico_from_png(png_icon))

    # Top-level Unicode-safe launcher OUTSIDE GEM_Construction_App/
    with open(os.path.join(STAGING_DIR, 'تشغيل.vbs'), 'wb') as f:
        f.write(ROOT_RUN_VBS.replace('\n', '\r\n').encode('ascii'))

    with open(os.path.join(app_root, 'run-silent.vbs'), 'wb') as f:
        f.write(APP_RUN_VBS.replace('\n', '\r\n').encode('ascii'))

    start_bat = START_BAT.replace('__BUILD_STAMP__', BUILD_STAMP)
    with open(os.path.join(app_root, 'START_GEM_APP.bat'), 'wb') as f:
        f.write(start_bat.replace('\n', '\r\n').encode('ascii'))

    shortcut_bat = CREATE_SHORTCUT_BAT.replace('__BUILD_STAMP__', BUILD_STAMP)
    with open(os.path.join(app_root, 'CREATE_DESKTOP_SHORTCUT.bat'), 'wb') as f:
        f.write(shortcut_bat.replace('\n', '\r\n').encode('ascii'))

    launcher_ps1 = LAUNCHER_PS1.replace('__BUILD_STAMP__', BUILD_STAMP)
    with open(os.path.join(app_root, 'launcher.ps1'), 'wb') as f:
        f.write(b'\xef\xbb\xbf' + launcher_ps1.replace('\n', '\r\n').encode('utf-8'))

    local_server = LOCAL_SERVER_MJS.replace('__BUILD_STAMP__', BUILD_STAMP)
    with open(os.path.join(app_root, 'local-server.mjs'), 'wb') as f:
        f.write(local_server.encode('utf-8'))

    sh_path = os.path.join(app_root, 'start-mac-linux.sh')
    with open(sh_path, 'wb') as f:
        f.write(START_MAC_LINUX_SH.replace('__BUILD_STAMP__', BUILD_STAMP).encode('utf-8'))
    os.chmod(sh_path, 0o755)

    with open(os.path.join(app_root, 'README.txt'), 'wb') as f:
        f.write(b'\xef\xbb\xbf' + README_TXT.replace('\n', '\r\n').encode('utf-8'))

    tmp_zip = OUTPUT_ZIP + '.tmp'
    with zipfile.ZipFile(tmp_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for dirpath, _, filenames in os.walk(STAGING_DIR):
            for fname in sorted(filenames):
                full_path = os.path.join(dirpath, fname)
                arcname = os.path.relpath(full_path, STAGING_DIR).replace('\\', '/')
                info = zipfile.ZipInfo.from_file(full_path, arcname)
                if fname.endswith('.sh'):
                    info.create_system = 3
                    info.external_attr = (0o755 & 0xFFFF) << 16
                else:
                    info.create_system = 0
                    info.external_attr = 0x20  # Standard Windows/DOS ARCHIVE attribute
                if not arcname.isascii():
                    info.flag_bits |= 0x800
                with open(full_path, 'rb') as src:
                    zf.writestr(info, src.read(), compress_type=zipfile.ZIP_DEFLATED)

    os.replace(tmp_zip, OUTPUT_ZIP)
    shutil.rmtree(STAGING_DIR)

    # Keep dist/assets/downloads synchronized if dist/ already exists
    dist_downloads_dir = os.path.join(DIST_DIR, 'assets', 'downloads')
    if os.path.isdir(dist_downloads_dir):
        shutil.copy2(OUTPUT_ZIP, os.path.join(dist_downloads_dir, os.path.basename(OUTPUT_ZIP)))

    size_mb = os.path.getsize(OUTPUT_ZIP) / (1024 * 1024)
    print(f'Created {OUTPUT_ZIP} ({size_mb:.2f} MB) [Build {BUILD_STAMP}]')


if __name__ == '__main__':
    main()
