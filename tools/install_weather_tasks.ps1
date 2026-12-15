# tools/install_weather_tasks.ps1
#
# Keeps the two weather layers current without a console window and without
# anyone at the machine:
#
#   space-earth live weather   every 10 min   tools/weather_live.py
#   space-earth bake weather   daily 06:20    tools/bake_weather.py 3
#
# Both run under pythonw.exe, so nothing flashes on screen. Re-runnable: the
# tasks are replaced each time. Remove with:
#   schtasks /delete /tn "space-earth live weather" /f
#   schtasks /delete /tn "space-earth bake weather" /f

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$py = (Get-Command python).Source
$pw = Join-Path (Split-Path $py) 'pythonw.exe'
if (-not (Test-Path $pw)) { throw "pythonw.exe not found beside $py" }

$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew

$live = New-ScheduledTaskAction -Execute $pw `
    -Argument ('"' + (Join-Path $root 'tools\weather_live.py') + '"') -WorkingDirectory $root
$liveTrig = New-ScheduledTaskTrigger -Once -At (Get-Date).Date `
    -RepetitionInterval (New-TimeSpan -Minutes 10)

$bake = New-ScheduledTaskAction -Execute $pw `
    -Argument ('"' + (Join-Path $root 'tools\bake_weather.py') + '" 3') -WorkingDirectory $root
$bakeTrig = New-ScheduledTaskTrigger -Daily -At '06:20'

Register-ScheduledTask -TaskName 'space-earth live weather' -Action $live `
    -Trigger $liveTrig -Settings $settings -Description `
    'Builds one geostationary cloud frame every 10 minutes for the space-earth page.' | Out-Null
Register-ScheduledTask -TaskName 'space-earth bake weather' -Action $bake `
    -Trigger $bakeTrig -Settings $settings -Description `
    'Bakes the last three daily true-colour + cloud-fraction frames into the archive.' | Out-Null

Write-Host "interpreter: $pw"
Get-ScheduledTask -TaskName 'space-earth *' |
    Select-Object TaskName, State | Format-Table -AutoSize
