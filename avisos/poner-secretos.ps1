# Guarda las dos llaves del programa de avisos como SECRETOS en GitHub.
# No muestra las llaves en pantalla. Después mueve la llave de Firebase a avisos\.secretos (fuera de GitHub).
$ErrorActionPreference = "Stop"
$env:Path = "C:\Program Files\GitHub CLI;C:\Program Files\Git\cmd;" + $env:Path
$repo = "0311jeriel/enlabrega-calendario"
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$sec = Join-Path $aqui ".secretos"

# 1) Llave de Firebase: la más reciente en Descargas (o ya movida a .secretos)
$llave = Get-ChildItem "$env:USERPROFILE\Downloads\*firebase-adminsdk*.json", "$sec\*firebase-adminsdk*.json" -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $llave) { Write-Host "No encontré la llave de Firebase en Descargas. Bájala primero." -ForegroundColor Red; exit 1 }
Get-Content $llave.FullName -Raw | gh secret set FIREBASE_SA --repo $repo
if ($llave.DirectoryName -ne $sec) { Move-Item $llave.FullName (Join-Path $sec $llave.Name) -Force }
Write-Host "FIREBASE_SA guardado en GitHub" -ForegroundColor Green

# 2) Llave privada de notificaciones
$vapid = Get-Content (Join-Path $sec "vapid.json") -Raw | ConvertFrom-Json
$vapid.privateKey | gh secret set VAPID_PRIVADA --repo $repo
Write-Host "VAPID_PRIVADA guardado en GitHub" -ForegroundColor Green
gh secret list --repo $repo
