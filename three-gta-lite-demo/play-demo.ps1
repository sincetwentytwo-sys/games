$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

function Test-PortAvailable {
    param([int]$Port)

    try {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
        $listener.Start()
        $listener.Stop()
        return $true
    } catch {
        return $false
    }
}

function Get-SelectedPort {
    foreach ($candidate in @(4280, 4281, 4282, 4173)) {
        if (Test-PortAvailable -Port $candidate) {
            return $candidate
        }
    }
    throw "No open local port was available for the demo."
}

if (-not (Test-Path (Join-Path $projectRoot "node_modules"))) {
    Write-Host "Installing packages..."
    npm install
    if ($LASTEXITCODE -ne 0) {
        throw "npm install failed."
    }
}

Write-Host "Building latest demo files..."
npm run build
if ($LASTEXITCODE -ne 0) {
    throw "npm run build failed."
}

$port = Get-SelectedPort
$serverCommand = "Set-Location `"$projectRoot`"; python -m http.server $port --directory dist"

Start-Process -FilePath "powershell.exe" -WorkingDirectory $projectRoot -ArgumentList @(
    "-NoExit",
    "-ExecutionPolicy", "Bypass",
    "-Command", $serverCommand
) | Out-Null

Start-Sleep -Seconds 3
Start-Process "http://127.0.0.1:$port" | Out-Null

Write-Host ""
Write-Host "Built demo started."
Write-Host "Browser URL: http://127.0.0.1:$port"
Write-Host "Close the extra PowerShell window when you want to stop the server."
