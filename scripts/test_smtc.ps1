[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media, ContentType = WindowsRuntime] | Out-Null
$async = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()
while (-not $async.IsCompleted) { Start-Sleep -Milliseconds 50 }
$mgr = $async.GetResults()

if (-not $mgr) {
    Write-Host "No SMTC Manager found"
    exit
}

$sessions = $mgr.GetSessions()
Write-Host "Total active sessions: $($sessions.Count)"

$current = $mgr.GetCurrentSession()
if ($current) {
    $propAsync = $current.TryGetMediaPropertiesAsync()
    while (-not $propAsync.IsCompleted) { Start-Sleep -Milliseconds 50 }
    $p = $propAsync.GetResults()
    Write-Host "Current Active Session:"
    Write-Host "  AppId:  $($current.SourceAppUserModelId)"
    Write-Host "  Title:  $($p.Title)"
    Write-Host "  Artist: $($p.Artist)"
    Write-Host "  Album:  $($p.AlbumTitle)"
    $timeline = $current.GetTimelineProperties()
    if ($timeline) {
        Write-Host "  Position: $($timeline.Position.TotalSeconds)s / $($timeline.EndTime.TotalSeconds)s"
    }
} else {
    Write-Host "No current active session."
    foreach ($s in $sessions) {
        $propAsync = $s.TryGetMediaPropertiesAsync()
        while (-not $propAsync.IsCompleted) { Start-Sleep -Milliseconds 50 }
        $p = $propAsync.GetResults()
        Write-Host "Found Session: $($s.SourceAppUserModelId) - $($p.Title) by $($p.Artist)"
    }
}
