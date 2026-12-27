param([ValidateSet('media','folder','reveal')][string]$Mode)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
if ($Mode -eq 'reveal') {
    Start-Process -FilePath explorer.exe -ArgumentList ('/select,"' + $env:VC_OUTPUT + '"')
    exit
}
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
$owner = New-Object System.Windows.Forms.Form
$owner.TopMost = $true
$owner.ShowInTaskbar = $false
$owner.Opacity = 0
$owner.Show()
try {
    if ($Mode -eq 'folder') {
        $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
        $dialog.Description = 'VietCut - Chon thu muc luu MP4'
        $dialog.ShowNewFolderButton = $true
        if ($dialog.ShowDialog($owner) -eq 'OK') { $dialog.SelectedPath }
    } else {
        $dialog = New-Object System.Windows.Forms.OpenFileDialog
        $dialog.Title = 'VietCut - Video / Audio'
        $dialog.Multiselect = $true
        $dialog.Filter = 'Video, Audio, Photo|*.mp4;*.mov;*.m4v;*.webm;*.mkv;*.avi;*.mp3;*.wav;*.m4a;*.ogg;*.aac;*.flac;*.opus;*.jpg;*.jpeg;*.png;*.webp'
        if ($dialog.ShowDialog($owner) -eq 'OK') { $dialog.FileNames }
    }
} finally { $owner.Dispose() }
