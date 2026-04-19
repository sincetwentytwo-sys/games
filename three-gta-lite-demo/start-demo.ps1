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

$portCandidates = @(4173, 4174, 4175, 5173)
$selectedPort = $null

foreach ($candidate in $portCandidates) {
    if (Test-PortAvailable -Port $candidate) {
        $selectedPort = $candidate
        break
    }
}

if ($null -eq $selectedPort) {
    throw "No open local port was available for the demo server."
}

if (-not (Test-Path (Join-Path $projectRoot "node_modules"))) {
    Write-Host "Installing packages for the demo..."
    npm install
    if ($LASTEXITCODE -ne 0) {
        throw "npm install failed."
    }
}

$command = "Set-Location `"$projectRoot`"; npm run dev -- --host 127.0.0.1 --port $selectedPort --strictPort"
Start-Process -FilePath "powershell.exe" -WorkingDirectory $projectRoot -ArgumentList @(
    "-NoExit",
    "-ExecutionPolicy", "Bypass",
    "-Command", $command
) | Out-Null

Start-Sleep -Seconds 4
Start-Process "http://127.0.0.1:$selectedPort" | Out-Null

Write-Host ""
Write-Host "Demo server started."
Write-Host "Browser URL: http://127.0.0.1:$selectedPort"
Write-Host "Close the extra PowerShell window when you want to stop the server."
