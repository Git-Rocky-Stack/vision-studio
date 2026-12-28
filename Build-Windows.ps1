#Requires -Version 5.1
<#
.SYNOPSIS
    Builds the Inno Setup installer for Windows.
.DESCRIPTION
    Runs scripts/build-windows.cjs, which builds the frontend and the Python
    backend, packages the app and compiles the installer. It needs Node.js,
    Python 3.12 and Inno Setup 6, and takes 30 to 60 minutes.

    This is not the installer users download: that one comes from
    `npm run package:win` (see WINDOWS_BUILD.md).
.PARAMETER Clean
    Delete every earlier build result first, node_modules and the backend's
    Python environment included.
.EXAMPLE
    .\Build-Windows.ps1
.EXAMPLE
    .\Build-Windows.ps1 -Clean
#>
param(
    [switch]$Clean
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js not found. Install it from https://nodejs.org/"
}

Push-Location $PSScriptRoot
try {
    if ($Clean) {
        npm run clean:all
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    node scripts/build-windows.cjs
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
