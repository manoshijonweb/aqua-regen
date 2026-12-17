# Builds the firmware and sends it to the ESP32 over Wi-Fi.
# The computer must be on the same network as the ESP32.
# The ESP32 must be awake: turn on developer mode on the web page and wait for its next
# hourly wake-up, or press EN on the board (awake for 10 minutes).
#   powershell -ExecutionPolicy Bypass -File firmware\update-over-wifi.ps1
#   add  -Address 192.168.x.x  if it has a different address (the Serial Monitor prints it)
param([string]$Address = "aqua-regen.local", [string]$Build = "$env:TEMP\aqua-regen-build")

$sketch = Join-Path $PSScriptRoot "aqua_regen"
$cli = "$env:ProgramFiles\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe"
$espota = Get-ChildItem "$env:LOCALAPPDATA\Arduino15\packages\esp32\hardware\esp32\*\tools\espota.exe" | Select-Object -Last 1 -ExpandProperty FullName
if (-not (Test-Path $cli) -or -not $espota) { Write-Host "Arduino IDE with the ESP32 boards package is needed."; exit 1 }

$line = Select-String (Join-Path $sketch "secrets.h") -Pattern '#define\s+OTA_PASSWORD\s+"([^"]+)"'
if (-not $line) { Write-Host "OTA_PASSWORD is missing from secrets.h."; exit 1 }
$password = $line.Matches[0].Groups[1].Value

# An old copy of the sketch had this the wrong way round, which leaves the pump running while the board sleeps
if (-not (Select-String (Join-Path $sketch "aqua_regen.ino") -Pattern '#define\s+RELAY_ON\s+HIGH')) {
  Write-Host "STOPPED: RELAY_ON must be HIGH in aqua_regen.ino. This looks like an old copy of the sketch. Nothing was sent."; exit 1
}

Write-Host "Building from scratch, so the version shown on the board is right. This can take a few minutes."
& $cli compile --clean -b esp32:esp32:esp32:PartitionScheme=min_spiffs --output-dir $Build $sketch
if ($LASTEXITCODE -ne 0) { Write-Host "Build failed. Nothing was sent."; exit 1 }

Write-Host "Sending to $Address. If Windows asks about network access, allow it on private networks."
& $espota -i $Address -p 3232 "--auth=$password" -f (Join-Path $Build "aqua_regen.ino.bin")
if ($LASTEXITCODE -ne 0) { Write-Host "The update did not go through. The ESP32 keeps its current firmware."; exit 1 }
Write-Host "Done. The ESP32 is restarting with the new firmware."
