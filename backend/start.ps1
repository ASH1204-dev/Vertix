param([switch]$WithFrontend)

$ErrorActionPreference = 'Stop'
$vertixFrontendProcess = $null
Push-Location -LiteralPath $PSScriptRoot
try {
    if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) { throw 'Run backend/setup.ps1 first.' }
    if (Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue) {
        throw 'Port 8000 already has a listener. Use the running backend or stop it from its own terminal.'
    }
    if ($WithFrontend) {
        $vertixFrontend = (Resolve-Path -LiteralPath '..\frontend').Path
        if (-not (Test-Path -LiteralPath (Join-Path $vertixFrontend 'node_modules/vite/bin/vite.js'))) {
            throw 'Install the frontend dependencies in frontend/ before using -WithFrontend.'
        }
        $vertixFrontendProcess = Start-Process node -ArgumentList 'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5173','--strictPort' -WorkingDirectory $vertixFrontend -WindowStyle Hidden -PassThru
        Write-Output 'Frontend: http://127.0.0.1:5173'
    }
    Write-Output 'Backend Swagger: http://127.0.0.1:8000/docs'
    & '.\.venv\Scripts\python.exe' -m uvicorn vertix.app:app --host 127.0.0.1 --port 8000 --no-proxy-headers --no-access-log --limit-concurrency 16 --timeout-graceful-shutdown 5
    if ($LASTEXITCODE) { throw 'The Vertix API exited unsuccessfully.' }
} finally {
    if ($vertixFrontendProcess -and -not $vertixFrontendProcess.HasExited) { Stop-Process -InputObject $vertixFrontendProcess }
    Pop-Location
}
