param(
    [string]$RootDir = (Split-Path -Parent $PSScriptRoot)
)

$RootDir = $RootDir.TrimEnd('\')
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$userDataDir = Join-Path $env:APPDATA "dynamic-island-windows"
if (-not (Test-Path $userDataDir)) {
    New-Item -ItemType Directory -Force -Path $userDataDir | Out-Null
}
$configPath = Join-Path $userDataDir "island-config.json"

$existing = $null
if (Test-Path $configPath) {
    try { $existing = Get-Content $configPath -Raw | ConvertFrom-Json } catch { $existing = $null }
}

# Detect installed browsers
function Test-Browser($id) {
    $pf = $env:ProgramFiles
    $pf86 = ${env:ProgramFiles(x86)}
    $la = $env:LOCALAPPDATA
    $paths = switch ($id) {
        'brave'   { @("$pf\BraveSoftware\Brave-Browser\Application\brave.exe", "$pf86\BraveSoftware\Brave-Browser\Application\brave.exe", "$la\BraveSoftware\Brave-Browser\Application\brave.exe") }
        'chrome'  { @("$pf\Google\Chrome\Application\chrome.exe", "$pf86\Google\Chrome\Application\chrome.exe", "$la\Google\Chrome\Application\chrome.exe") }
        'edge'    { @("$pf86\Microsoft\Edge\Application\msedge.exe", "$pf\Microsoft\Edge\Application\msedge.exe") }
        'firefox' { @("$pf\Mozilla Firefox\firefox.exe", "$pf86\Mozilla Firefox\firefox.exe") }
        'opera'   { @("$la\Programs\Opera\opera.exe", "$la\Programs\Opera GX\opera.exe", "$pf\Opera\opera.exe") }
        default   { @() }
    }
    foreach ($p in $paths) { if ($p -and (Test-Path $p)) { return $true } }
    return $false
}

$browserOptions = @(
    @{ Id = 'default'; Label = 'System Default Browser' }
    @{ Id = 'brave';   Label = 'Brave' + $(if (Test-Browser 'brave') { ' (Detected)' } else { '' }) }
    @{ Id = 'chrome';  Label = 'Google Chrome' + $(if (Test-Browser 'chrome') { ' (Detected)' } else { '' }) }
    @{ Id = 'edge';    Label = 'Microsoft Edge' + $(if (Test-Browser 'edge') { ' (Detected)' } else { '' }) }
    @{ Id = 'firefox'; Label = 'Firefox' + $(if (Test-Browser 'firefox') { ' (Detected)' } else { '' }) }
    @{ Id = 'opera';   Label = 'Opera' + $(if (Test-Browser 'opera') { ' (Detected)' } else { '' }) }
)

$themeOptions = @(
    @{ Id = 'glass';       Label = 'Glass' }
    @{ Id = 'acrylic';     Label = 'Acrylic' }
    @{ Id = 'black';       Label = 'Black' }
    @{ Id = 'pure_black';  Label = 'Pure Black' }
    @{ Id = 'pure_white';  Label = 'Pure White' }
    @{ Id = 'graphite';    Label = 'Graphite' }
    @{ Id = 'rose';        Label = 'Rosé' }
    @{ Id = 'lavender';    Label = 'Lavender' }
    @{ Id = 'peach';       Label = 'Peach' }
    @{ Id = 'sakura';      Label = 'Sakura' }
    @{ Id = 'candy_glass'; Label = 'Candy Glass' }
)

$glowOptions = @(
    @{ Id = 'none';    Label = 'None (No Glow)' }
    @{ Id = 'accent';  Label = 'Match Accent' }
    @{ Id = '#3b5bdb'; Label = 'Indigo (#3b5bdb)' }
    @{ Id = '#228be6'; Label = 'Blue (#228be6)' }
    @{ Id = '#7950f2'; Label = 'Purple (#7950f2)' }
    @{ Id = '#15aabf'; Label = 'Cyan (#15aabf)' }
    @{ Id = '#40c057'; Label = 'Green (#40c057)' }
    @{ Id = '#e6a117'; Label = 'Amber (#e6a117)' }
    @{ Id = '#f06595'; Label = 'Pink (#f06595)' }
    @{ Id = '#e03131'; Label = 'Red (#e03131)' }
    @{ Id = '#eef2f7'; Label = 'White (#eef2f7)' }
    @{ Id = 'custom';  Label = 'Custom Hex Colour...' }
)

$bgDark   = [System.Drawing.Color]::FromArgb(14, 15, 22)
$cardDark = [System.Drawing.Color]::FromArgb(24, 26, 36)
$fgText   = [System.Drawing.Color]::FromArgb(242, 244, 248)
$fgMuted  = [System.Drawing.Color]::FromArgb(156, 163, 180)
$accentBg = [System.Drawing.Color]::FromArgb(194, 37, 92)

$form = New-Object System.Windows.Forms.Form
$form.Text = "Dynamic Isle for Windows — Setup"
$form.Size = New-Object System.Drawing.Size(520, 585)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false
$form.BackColor = $bgDark
$form.ForeColor = $fgText
$form.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)

$icoPath = Join-Path $RootDir "assets\icon.ico"
$pngPath = Join-Path $RootDir "assets\icon.png"
if (Test-Path $icoPath) {
    $form.Icon = New-Object System.Drawing.Icon($icoPath)
}

# Header
$headerPanel = New-Object System.Windows.Forms.Panel
$headerPanel.Location = New-Object System.Drawing.Point(18, 16)
$headerPanel.Size = New-Object System.Drawing.Size(468, 66)
$headerPanel.BackColor = $cardDark
$form.Controls.Add($headerPanel)

if (Test-Path $pngPath) {
    $pic = New-Object System.Windows.Forms.PictureBox
    $pic.Image = [System.Drawing.Image]::FromFile($pngPath)
    $pic.SizeMode = "Zoom"
    $pic.Location = New-Object System.Drawing.Point(12, 9)
    $pic.Size = New-Object System.Drawing.Size(48, 48)
    $headerPanel.Controls.Add($pic)
}

$lblTitle = New-Object System.Windows.Forms.Label
$lblTitle.Text = "Dynamic Isle for Windows"
$lblTitle.Font = New-Object System.Drawing.Font("Segoe UI Semibold", 13)
$lblTitle.Location = New-Object System.Drawing.Point(72, 10)
$lblTitle.AutoSize = $true
$headerPanel.Controls.Add($lblTitle)

$lblSub = New-Object System.Windows.Forms.Label
$lblSub.Text = "Configure your browser, delay, glow, and startup preferences."
$lblSub.ForeColor = $fgMuted
$lblSub.Location = New-Object System.Drawing.Point(73, 36)
$lblSub.AutoSize = $true
$headerPanel.Controls.Add($lblSub)

function Add-RowLabel($text, $y) {
    $lbl = New-Object System.Windows.Forms.Label
    $lbl.Text = $text
    $lbl.Location = New-Object System.Drawing.Point(22, $y)
    $lbl.Size = New-Object System.Drawing.Size(205, 24)
    $lbl.TextAlign = "MiddleLeft"
    $form.Controls.Add($lbl)
}

function Style-Input($ctrl) {
    $ctrl.BackColor = $cardDark
    $ctrl.ForeColor = $fgText
    $ctrl.FlatStyle = "Flat"
    $form.Controls.Add($ctrl)
}

# 1. Browser
$y = 100
Add-RowLabel "Preferred web browser" $y
$cbBrowser = New-Object System.Windows.Forms.ComboBox
$cbBrowser.DropDownStyle = "DropDownList"
$cbBrowser.Location = New-Object System.Drawing.Point(232, $y)
$cbBrowser.Size = New-Object System.Drawing.Size(250, 26)
foreach ($b in $browserOptions) { [void]$cbBrowser.Items.Add($b.Label) }
$defaultBrowser = if ($existing -and $existing.browser) { $existing.browser } elseif (Test-Browser 'brave') { 'brave' } else { 'default' }
$bIdx = 0; for ($i = 0; $i -lt $browserOptions.Count; $i++) { if ($browserOptions[$i].Id -eq $defaultBrowser) { $bIdx = $i } }
$cbBrowser.SelectedIndex = $bIdx
Style-Input $cbBrowser

# 2. Collapse Delay
$y += 42
Add-RowLabel "Auto-collapse delay (ms, 1-5000)" $y
$numDelay = New-Object System.Windows.Forms.NumericUpDown
$numDelay.Minimum = 1
$numDelay.Maximum = 5000
$numDelay.Value = if ($existing -and $existing.collapseDelay) { [Math]::Max(1, [Math]::Min(5000, [int]$existing.collapseDelay)) } else { 350 }
$numDelay.Location = New-Object System.Drawing.Point(232, $y)
$numDelay.Size = New-Object System.Drawing.Size(120, 26)
$numDelay.BackColor = $cardDark
$numDelay.ForeColor = $fgText
$numDelay.BorderStyle = "FixedSingle"
$form.Controls.Add($numDelay)

$lblMsHint = New-Object System.Windows.Forms.Label
$lblMsHint.Text = "ms after cursor leaves"
$lblMsHint.ForeColor = $fgMuted
$lblMsHint.Location = New-Object System.Drawing.Point(360, ($y + 3))
$lblMsHint.AutoSize = $true
$form.Controls.Add($lblMsHint)

# 3. Theme
$y += 42
Add-RowLabel "Surface theme" $y
$cbTheme = New-Object System.Windows.Forms.ComboBox
$cbTheme.DropDownStyle = "DropDownList"
$cbTheme.Location = New-Object System.Drawing.Point(232, $y)
$cbTheme.Size = New-Object System.Drawing.Size(250, 26)
foreach ($t in $themeOptions) { [void]$cbTheme.Items.Add($t.Label) }
$curTheme = if ($existing -and $existing.theme) { $existing.theme } else { 'glass' }
$tIdx = 0; for ($i = 0; $i -lt $themeOptions.Count; $i++) { if ($themeOptions[$i].Id -eq $curTheme) { $tIdx = $i } }
$cbTheme.SelectedIndex = $tIdx
Style-Input $cbTheme

# 4. Glow Colour
$y += 42
Add-RowLabel "Island glow colour" $y
$cbGlow = New-Object System.Windows.Forms.ComboBox
$cbGlow.DropDownStyle = "DropDownList"
$cbGlow.Location = New-Object System.Drawing.Point(232, $y)
$cbGlow.Size = New-Object System.Drawing.Size(206, 26)
foreach ($g in $glowOptions) { [void]$cbGlow.Items.Add($g.Label) }
$curGlow = if ($existing -and $existing.glowColor) { $existing.glowColor } else { 'none' }
$script:CustomGlowHex = if ($curGlow -match '^#[0-9a-fA-F]{6}$') { $curGlow } else { '#3b5bdb' }
$gIdx = 0
for ($i = 0; $i -lt $glowOptions.Count; $i++) { if ($glowOptions[$i].Id -ieq $curGlow) { $gIdx = $i } }
if ($curGlow -match '^#[0-9a-fA-F]{6}$' -and $gIdx -eq 0) { $gIdx = $glowOptions.Count - 1 }
$cbGlow.SelectedIndex = $gIdx
Style-Input $cbGlow

$btnCustomGlow = New-Object System.Windows.Forms.Button
$btnCustomGlow.Location = New-Object System.Drawing.Point(444, $y)
$btnCustomGlow.Size = New-Object System.Drawing.Size(38, 25)
$btnCustomGlow.FlatStyle = "Flat"
$btnCustomGlow.BackColor = [System.Drawing.ColorTranslator]::FromHtml($script:CustomGlowHex)
$btnCustomGlow.Add_Click({
    $dlg = New-Object System.Windows.Forms.ColorDialog
    $dlg.FullOpen = $true
    if ($dlg.ShowDialog() -eq "OK") {
        $script:CustomGlowHex = "#{0:X2}{1:X2}{2:X2}" -f $dlg.Color.R, $dlg.Color.G, $dlg.Color.B
        $btnCustomGlow.BackColor = $dlg.Color
        $cbGlow.SelectedIndex = $glowOptions.Count - 1
    }
})
$form.Controls.Add($btnCustomGlow)

# 5. Position
$y += 42
Add-RowLabel "Top screen position" $y
$cbPos = New-Object System.Windows.Forms.ComboBox
$cbPos.DropDownStyle = "DropDownList"
$cbPos.Location = New-Object System.Drawing.Point(232, $y)
$cbPos.Size = New-Object System.Drawing.Size(250, 26)
@('center', 'left', 'right') | ForEach-Object { [void]$cbPos.Items.Add($_) }
$curPos = if ($existing -and $existing.position) { $existing.position } else { 'center' }
$cbPos.SelectedItem = $curPos
if ($cbPos.SelectedIndex -lt 0) { $cbPos.SelectedIndex = 0 }
Style-Input $cbPos

# 6. Weather City + Temp Unit
$y += 42
Add-RowLabel "Weather city (optional)" $y
$txtCity = New-Object System.Windows.Forms.TextBox
$txtCity.Location = New-Object System.Drawing.Point(232, $y)
$txtCity.Size = New-Object System.Drawing.Size(176, 25)
$txtCity.Text = if ($existing -and $existing.weatherCity) { $existing.weatherCity } else { "" }
$txtCity.BackColor = $cardDark
$txtCity.ForeColor = $fgText
$txtCity.BorderStyle = "FixedSingle"
$form.Controls.Add($txtCity)

$cbUnit = New-Object System.Windows.Forms.ComboBox
$cbUnit.DropDownStyle = "DropDownList"
$cbUnit.Location = New-Object System.Drawing.Point(416, $y)
$cbUnit.Size = New-Object System.Drawing.Size(66, 26)
[void]$cbUnit.Items.Add("C")
[void]$cbUnit.Items.Add("F")
$curUnit = if ($existing -and $existing.tempUnit -eq 'F') { 'F' } else { 'C' }
$cbUnit.SelectedItem = $curUnit
Style-Input $cbUnit

# 7. Checkboxes
$y += 48
$chkStartup = New-Object System.Windows.Forms.CheckBox
$chkStartup.Text = "Launch automatically when Windows starts"
$chkStartup.Location = New-Object System.Drawing.Point(22, $y)
$chkStartup.Size = New-Object System.Drawing.Size(450, 24)
$chkStartup.Checked = if ($existing -and $null -ne $existing.launchOnStartup) { [bool]$existing.launchOnStartup } else { $true }
$form.Controls.Add($chkStartup)

$y += 28
$chkShortcuts = New-Object System.Windows.Forms.CheckBox
$chkShortcuts.Text = "Create app & Desktop shortcuts with Dynamic Isle icon"
$chkShortcuts.Location = New-Object System.Drawing.Point(22, $y)
$chkShortcuts.Size = New-Object System.Drawing.Size(450, 24)
$chkShortcuts.Checked = $true
$form.Controls.Add($chkShortcuts)

$y += 28
$chkLaunchNow = New-Object System.Windows.Forms.CheckBox
$chkLaunchNow.Text = "Launch Dynamic Isle for Windows after saving"
$chkLaunchNow.Location = New-Object System.Drawing.Point(22, $y)
$chkLaunchNow.Size = New-Object System.Drawing.Size(450, 24)
$chkLaunchNow.Checked = $true
$form.Controls.Add($chkLaunchNow)

# Note about websites
$y += 32
$lblSitesNote = New-Object System.Windows.Forms.Label
$lblSitesNote.Text = "Note: Quick Websites starts empty so you can add your own favourite sites."
$lblSitesNote.ForeColor = $fgMuted
$lblSitesNote.Location = New-Object System.Drawing.Point(22, $y)
$lblSitesNote.Size = New-Object System.Drawing.Size(460, 20)
$form.Controls.Add($lblSitesNote)

# Save & Finish buttons
$btnCancel = New-Object System.Windows.Forms.Button
$btnCancel.Text = "Cancel"
$btnCancel.Location = New-Object System.Drawing.Point(262, 496)
$btnCancel.Size = New-Object System.Drawing.Size(96, 34)
$btnCancel.FlatStyle = "Flat"
$btnCancel.BackColor = $cardDark
$btnCancel.ForeColor = $fgText
$btnCancel.Add_Click({ $form.Close() })
$form.Controls.Add($btnCancel)

$btnSave = New-Object System.Windows.Forms.Button
$btnSave.Text = "Save && Finish"
$btnSave.Location = New-Object System.Drawing.Point(366, 496)
$btnSave.Size = New-Object System.Drawing.Size(118, 34)
$btnSave.FlatStyle = "Flat"
$btnSave.BackColor = $accentBg
$btnSave.ForeColor = [System.Drawing.Color]::White
$btnSave.Font = New-Object System.Drawing.Font("Segoe UI Semibold", 9.5)

function New-IconShortcut($lnkPath, $targetPath, $workDir, $desc) {
    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut($lnkPath)
    $sc.TargetPath = $targetPath
    $sc.WorkingDirectory = $workDir
    $sc.Description = $desc
    $sc.WindowStyle = 7  # Minimized cmd flash while spawning Electron
    if (Test-Path $icoPath) {
        $sc.IconLocation = "$icoPath, 0"
    }
    $sc.Save()
}

$btnSave.Add_Click({
    $selBrowserId = $browserOptions[$cbBrowser.SelectedIndex].Id
    $selThemeId   = $themeOptions[$cbTheme.SelectedIndex].Id
    $selGlowRaw   = $glowOptions[$cbGlow.SelectedIndex].Id
    $selGlowId    = if ($selGlowRaw -eq 'custom') { $script:CustomGlowHex } else { $selGlowRaw }

    $cfg = [ordered]@{
        theme              = $selThemeId
        accent             = if ($existing -and $existing.accent) { $existing.accent } else { '#b565a7' }
        position           = [string]$cbPos.SelectedItem
        pinned             = if ($existing -and $null -ne $existing.pinned) { [bool]$existing.pinned } else { $false }
        collapseDelay      = [int]$numDelay.Value
        showAlbumGlow      = ($selGlowId -ne 'none')
        glowColor          = $selGlowId
        showVisualizer     = if ($existing -and $null -ne $existing.showVisualizer) { [bool]$existing.showVisualizer } else { $true }
        mediaSource        = if ($existing -and $existing.mediaSource) { $existing.mediaSource } else { 'auto' }
        browser            = $selBrowserId
        openSitesInApp     = $true
        focusMinutes       = if ($existing -and $existing.focusMinutes) { [int]$existing.focusMinutes } else { 25 }
        breakMinutes       = if ($existing -and $existing.breakMinutes) { [int]$existing.breakMinutes } else { 5 }
        weatherCity        = $txtCity.Text.Trim()
        tempUnit           = [string]$cbUnit.SelectedItem
        launchOnStartup    = [bool]$chkStartup.Checked
        showTrayIcon       = $false
        startupInitialized = $true
        sites              = if ($existing -and $existing.sites) { @($existing.sites) } else { @() }
        notes              = if ($existing -and $existing.notes) { $existing.notes } else { "" }
        files              = if ($existing -and $existing.files) { @($existing.files) } else { @() }
        clipboard          = if ($existing -and $existing.clipboard) { @($existing.clipboard) } else { @() }
        notifications      = if ($existing -and $existing.notifications) { @($existing.notifications) } else { @() }
        dismissedNotifIds  = if ($existing -and $existing.dismissedNotifIds) { @($existing.dismissedNotifIds) } else { @() }
        customTracks       = if ($existing -and $existing.customTracks) { @($existing.customTracks) } else { @() }
    }

    $json = $cfg | ConvertTo-Json -Depth 6
    [System.IO.File]::WriteAllText($configPath, $json, [System.Text.UTF8Encoding]::new($false))

    # Create icon-tagged shortcuts
    $startBat = Join-Path $RootDir "Start Dynamic Isle for Windows.bat"
    $setupBat = Join-Path $RootDir "Setup Dynamic Isle.bat"
    if ($chkShortcuts.Checked) {
        New-IconShortcut (Join-Path $RootDir "Dynamic Isle for Windows.lnk") $startBat $RootDir "Launch Dynamic Isle for Windows"
        New-IconShortcut (Join-Path $RootDir "Setup Dynamic Isle.lnk") $setupBat $RootDir "Setup Dynamic Isle for Windows"
        $desktop = [Environment]::GetFolderPath("Desktop")
        if ($desktop -and (Test-Path $desktop)) {
            New-IconShortcut (Join-Path $desktop "Dynamic Isle for Windows.lnk") $startBat $RootDir "Launch Dynamic Isle for Windows"
        }
    }

    if ($chkLaunchNow.Checked) {
        Get-Process -Name electron -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 400
        Start-Process -FilePath "explorer.exe" -ArgumentList "`"$startBat`""
    }

    # Switch wizard to final completion page
    foreach ($ctrl in @($form.Controls)) {
        if ($ctrl -ne $headerPanel) { $ctrl.Visible = $false }
    }
    $donePanel.Visible = $true
    $donePanel.BringToFront()
})
$form.Controls.Add($btnSave)

# Final Setup Complete Page (shown after installation & saving settings)
$donePanel = New-Object System.Windows.Forms.Panel
$donePanel.Location = New-Object System.Drawing.Point(18, 94)
$donePanel.Size = New-Object System.Drawing.Size(468, 444)
$donePanel.BackColor = $bgDark
$donePanel.Visible = $false
$form.Controls.Add($donePanel)

$lblDoneTitle = New-Object System.Windows.Forms.Label
$lblDoneTitle.Text = "Setup Installed Successfully!"
$lblDoneTitle.Font = New-Object System.Drawing.Font("Segoe UI", 14, [System.Drawing.FontStyle]::Bold)
$lblDoneTitle.ForeColor = [System.Drawing.Color]::FromArgb(64, 192, 87)
$lblDoneTitle.Location = New-Object System.Drawing.Point(10, 18)
$lblDoneTitle.Size = New-Object System.Drawing.Size(448, 32)
$donePanel.Controls.Add($lblDoneTitle)

$lblDoneDesc = New-Object System.Windows.Forms.Label
$lblDoneDesc.Text = "Dynamic Isle for Windows is configured with your browser, delay, theme, glow, and shortcuts.`r`nHover or click the top pill (or press Alt+I) anytime to open it."
$lblDoneDesc.ForeColor = $fgMuted
$lblDoneDesc.Font = New-Object System.Drawing.Font("Segoe UI", 9.8)
$lblDoneDesc.Location = New-Object System.Drawing.Point(10, 58)
$lblDoneDesc.Size = New-Object System.Drawing.Size(448, 54)
$donePanel.Controls.Add($lblDoneDesc)

$creatorBox = New-Object System.Windows.Forms.Panel
$creatorBox.Location = New-Object System.Drawing.Point(10, 140)
$creatorBox.Size = New-Object System.Drawing.Size(448, 152)
$creatorBox.BackColor = $cardDark
$donePanel.Controls.Add($creatorBox)

$instaUrl = "https://www.instagram.com/m.uzairx.3/"
$boldCreatorFont = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
$boldIgFont = New-Object System.Drawing.Font("Segoe UI", 11, [System.Drawing.FontStyle]::Bold)
$boldLinkFont = New-Object System.Drawing.Font("Segoe UI", 11, [System.Drawing.FontStyle]::Bold)

$lblMadeBy = New-Object System.Windows.Forms.Label
$lblMadeBy.Text = "Creator Credits - Mohammad Uzair"
$lblMadeBy.Font = $boldCreatorFont
$lblMadeBy.ForeColor = [System.Drawing.Color]::White
$lblMadeBy.Location = New-Object System.Drawing.Point(16, 18)
$lblMadeBy.Size = New-Object System.Drawing.Size(416, 28)
$creatorBox.Controls.Add($lblMadeBy)

$lblIgHandle = New-Object System.Windows.Forms.Label
$lblIgHandle.Text = "IG - @m.uzairx.3"
$lblIgHandle.Font = $boldIgFont
$lblIgHandle.ForeColor = [System.Drawing.Color]::FromArgb(226, 230, 240)
$lblIgHandle.Location = New-Object System.Drawing.Point(16, 52)
$lblIgHandle.Size = New-Object System.Drawing.Size(416, 24)
$creatorBox.Controls.Add($lblIgHandle)

$lnkFollow = New-Object System.Windows.Forms.LinkLabel
$lnkFollow.Text = "Click to follow the creator"
$lnkFollow.Font = $boldLinkFont
$lnkFollow.LinkColor = [System.Drawing.Color]::FromArgb(255, 117, 168)
$lnkFollow.ActiveLinkColor = [System.Drawing.Color]::White
$lnkFollow.VisitedLinkColor = [System.Drawing.Color]::FromArgb(255, 117, 168)
$lnkFollow.LinkBehavior = [System.Windows.Forms.LinkBehavior]::AlwaysUnderline
$lnkFollow.Location = New-Object System.Drawing.Point(16, 92)
$lnkFollow.Size = New-Object System.Drawing.Size(416, 28)
$lnkFollow.Add_LinkClicked({ Start-Process $instaUrl })
$creatorBox.Controls.Add($lnkFollow)

$btnDone = New-Object System.Windows.Forms.Button
$btnDone.Text = "Done"
$btnDone.Location = New-Object System.Drawing.Point(346, 396)
$btnDone.Size = New-Object System.Drawing.Size(112, 36)
$btnDone.FlatStyle = "Flat"
$btnDone.BackColor = $accentBg
$btnDone.ForeColor = [System.Drawing.Color]::White
$btnDone.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$btnDone.Add_Click({ $form.Close() })
$donePanel.Controls.Add($btnDone)

[void]$form.ShowDialog()
