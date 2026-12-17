$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) {
        py -3.13 -m venv .venv
        if ($LASTEXITCODE) { throw 'Could not create the Python 3.13 virtual environment.' }
    }
    & '.\.venv\Scripts\python.exe' -m pip install -r requirements.txt
    if ($LASTEXITCODE) { throw 'Python dependency installation failed.' }
    npm install --prefix .swagger --no-package-lock --no-save --ignore-scripts swagger-ui-dist@5.36.0
    if ($LASTEXITCODE) { throw 'Swagger UI asset installation failed.' }
    & '.\.venv\Scripts\python.exe' -m pip check
    if ($LASTEXITCODE) { throw 'The installed Python dependencies are inconsistent.' }
} finally {
    Pop-Location
}
