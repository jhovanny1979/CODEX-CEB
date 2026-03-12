param(
  [int]$Port = 5500,
  [string]$BindHost = '127.0.0.1'
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Write-Host "[UTF8] Verificando codificacion del frontend..." -ForegroundColor Yellow
python .\encoding_guard.py --root $root --fix
if ($LASTEXITCODE -ne 0) {
  Write-Host "[UTF8] Fallo la verificacion/correccion de codificacion." -ForegroundColor Red
  exit $LASTEXITCODE
}

python .\serve_front_utf8.py --host $BindHost --port $Port
