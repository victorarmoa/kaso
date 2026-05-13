$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$legacyRoot = Join-Path $repoRoot "legacy\\monorepo"

$apps = Join-Path $repoRoot "apps"
$packages = Join-Path $repoRoot "packages"

New-Item -ItemType Directory -Force -Path $legacyRoot | Out-Null

function Move-IfExists($sourcePath) {
    if (!(Test-Path -LiteralPath $sourcePath)) {
        Write-Host "[skip] $sourcePath no existe"
        return
    }

    $name = Split-Path -Leaf $sourcePath
    $destPath = Join-Path $legacyRoot $name

    if (Test-Path -LiteralPath $destPath) {
        throw "Destino ya existe: $destPath (abortar para no pisar datos)"
    }

    Move-Item -LiteralPath $sourcePath -Destination $destPath
    Write-Host "[moved] $sourcePath -> $destPath"
}

Move-IfExists $apps
Move-IfExists $packages

Write-Host "[ok] Legado monorepo archivado en $legacyRoot"

