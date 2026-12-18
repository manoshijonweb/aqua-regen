# Builds the firmware and uploads it to Firebase. The board downloads and installs it by itself
# at its next hourly wake-up (or within a minute if it is awake), from any network.
# Needs: Arduino IDE with the ESP32 boards package, Node.js, and "npx firebase-tools login" done once.
#   powershell -ExecutionPolicy Bypass -File firmware\update-online.ps1
param([string]$Project = "aqua-regen", [string]$Device = "aqua-regen-1", [string]$Build = "$env:TEMP\aqua-regen-build")
$ErrorActionPreference = "Stop"

$sketch = Join-Path $PSScriptRoot "aqua_regen"
$cli = "$env:ProgramFiles\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe"
if (-not (Test-Path $cli)) { Write-Host "Arduino IDE with the ESP32 boards package is needed."; exit 1 }

# An old copy of the sketch had this the wrong way round, which leaves the pump running while the board sleeps
if (-not (Select-String (Join-Path $sketch "aqua_regen.ino") -Pattern '#define\s+RELAY_ON\s+HIGH')) {
  Write-Host "STOPPED: RELAY_ON must be HIGH in aqua_regen.ino. This looks like an old copy of the sketch. Nothing was uploaded."; exit 1
}

Write-Host "Building from scratch. This can take a few minutes."
& $cli compile --clean -b esp32:esp32:esp32:PartitionScheme=min_spiffs --output-dir $Build $sketch
if ($LASTEXITCODE -ne 0) { Write-Host "Build failed. Nothing was uploaded."; exit 1 }

$bin = Join-Path $Build "aqua_regen.ino.bin"
$bytes = [IO.File]::ReadAllBytes($bin)
$md5 = (Get-FileHash $bin -Algorithm MD5).Hash.ToLower()
$pieceSize = 8192
$pieces = for ($i = 0; $i -lt $bytes.Length; $i += $pieceSize) { [Convert]::ToBase64String($bytes, $i, [Math]::Min($pieceSize, $bytes.Length - $i)) }

# The file holds the passwords from secrets.h: the database rules let only the board read it
$work = New-Item -ItemType Directory -Force (Join-Path $env:TEMP "aqua-regen-upload")
$files = Join-Path $work "files.json"
$offer = Join-Path $work "offer.json"
[IO.File]::WriteAllText($files, '{"' + $md5 + '":["' + ($pieces -join '","') + '"]}')
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
[IO.File]::WriteAllText($offer, "{`"md5`":`"$md5`",`"size`":$($bytes.Length),`"chunks`":$($pieces.Count),`"chunkSize`":$pieceSize,`"ts`":$ts}")

Write-Host "Uploading version $($md5.Substring(0, 7)) ($([Math]::Round($bytes.Length / 1MB, 2)) MB)."
# The file first, then the notice, so the board never looks for a file that isn't there yet. Older files are replaced.
& npx --yes firebase-tools database:set "/devices/$Device/firmwareFiles" $files --project $Project --force
if ($LASTEXITCODE -ne 0) { Write-Host "Upload failed. Run: npx firebase-tools login"; exit 1 }
& npx --yes firebase-tools database:set "/devices/$Device/firmware" $offer --project $Project --force
if ($LASTEXITCODE -ne 0) { Write-Host "Upload failed."; exit 1 }
Remove-Item -Recurse -Force $work
Write-Host "Done. The board installs version $($md5.Substring(0, 7)) at its next wake-up. The web page shows its version under Controls."
