import sys
import os
import json
import time
import threading
import subprocess
import ctypes
import struct
from ctypes import wintypes
import winreg
import psutil

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8")

write_lock = threading.Lock()


def emit(event_type, payload):
    msg = json.dumps({"type": event_type, "data": payload}, ensure_ascii=False)
    with write_lock:
        sys.stdout.write(msg + "\n")
        sys.stdout.flush()


PS_INIT = r"""
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace WinNative {
    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr pNotify);
        int UnregisterControlChangeNotify(IntPtr pNotify);
        int GetChannelCount(out uint pnChannelCount);
        int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
        int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
        int GetMasterVolumeLevel(out float pfLevelDB);
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
        int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
        int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
        int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
    }

    [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionManager2 {
        int GetAudioSessionControl(IntPtr AudioSessionGuid, uint StreamFlags, out IntPtr SessionControl);
        int GetSimpleAudioVolume(IntPtr AudioSessionGuid, uint StreamFlags, out IntPtr AudioVolume);
        int GetSessionEnumerator(out IAudioSessionEnumerator SessionEnum);
    }

    [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionEnumerator {
        int GetCount(out int SessionCount);
        int GetSession(int SessionCount, out IAudioSessionControl Session);
    }

    [Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionControl {
        int GetState(out int pRetVal);
        int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
        int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
        int GetGroupingParam(out Guid pRetVal);
        int SetGroupingParam(ref Guid Override, ref Guid EventContext);
        int RegisterAudioSessionNotification(IntPtr NewNotifications);
        int UnregisterAudioSessionNotification(IntPtr NewNotifications);
    }

    [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionControl2 {
        int GetState(out int pRetVal);
        int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
        int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
        int GetGroupingParam(out Guid pRetVal);
        int SetGroupingParam(ref Guid Override, ref Guid EventContext);
        int RegisterAudioSessionNotification(IntPtr NewNotifications);
        int UnregisterAudioSessionNotification(IntPtr NewNotifications);
        int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int GetProcessId(out uint pRetVal);
        int IsSystemSoundsSession();
        int SetDuckingPreference(bool optOut);
    }

    [Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioMeterInformation {
        int GetPeakValue(out float pfPeak);
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumerator {}

    public class Audio {
        static IMMDevice GetDefaultDevice() {
            var enumerator = new MMDeviceEnumerator() as IMMDeviceEnumerator;
            IMMDevice dev;
            enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
            return dev;
        }
        static IAudioEndpointVolume GetVol() {
            IMMDevice dev = GetDefaultDevice();
            Guid iid = typeof(IAudioEndpointVolume).GUID;
            object o;
            dev.Activate(ref iid, 1, IntPtr.Zero, out o);
            return (IAudioEndpointVolume)o;
        }
        public static int GetVolume() {
            float v = 0;
            GetVol().GetMasterVolumeLevelScalar(out v);
            return (int)Math.Round(v * 100);
        }
        public static void SetVolume(int pct) {
            float v = Math.Max(0f, Math.Min(1f, pct / 100f));
            Guid g = Guid.Empty;
            GetVol().SetMasterVolumeLevelScalar(v, ref g);
        }
        public static bool GetMute() {
            bool m = false;
            GetVol().GetMute(out m);
            return m;
        }
        public static void SetMute(bool m) {
            Guid g = Guid.Empty;
            GetVol().SetMute(m, ref g);
        }

        public static string GetActiveAudioSession() {
            try {
                IMMDevice dev = GetDefaultDevice();
                Guid iidMgr = typeof(IAudioSessionManager2).GUID;
                object mgrObj;
                dev.Activate(ref iidMgr, 1, IntPtr.Zero, out mgrObj);
                var mgr = (IAudioSessionManager2)mgrObj;
                IAudioSessionEnumerator enumSess;
                mgr.GetSessionEnumerator(out enumSess);
                int count = 0;
                enumSess.GetCount(out count);
                float bestPeak = 0f;
                string bestName = "";
                string bestTitle = "";

                for (int i = 0; i < count; i++) {
                    IAudioSessionControl ctrl;
                    enumSess.GetSession(i, out ctrl);
                    if (ctrl == null) continue;
                    int state = 0;
                    ctrl.GetState(out state);
                    if (state != 1) continue; // Active only
                    var ctrl2 = ctrl as IAudioSessionControl2;
                    if (ctrl2 != null && ctrl2.IsSystemSoundsSession() == 0) continue;
                    var meter = ctrl as IAudioMeterInformation;
                    float peak = 0f;
                    if (meter != null) meter.GetPeakValue(out peak);
                    if (peak > 0.006f && peak > bestPeak) {
                        uint pid = 0;
                        if (ctrl2 != null) ctrl2.GetProcessId(out pid);
                        if (pid != 0) {
                            try {
                                var proc = Process.GetProcessById((int)pid);
                                string pname = (proc.ProcessName ?? "").ToLowerInvariant();
                                if (pname == "electron" || pname.Contains("fxsound") || pname == "audiodg" ||
                                    pname == "svchost" || pname == "system" || pname == "idle" ||
                                    pname.Contains("droidcam") || pname.Contains("voicemeeter") ||
                                    pname.Contains("equalizer") || pname.Contains("nahimic") ||
                                    pname.Contains("rtkaud") || pname.Contains("nvcontainer") ||
                                    pname.Contains("nvidia") || pname == "conhost") continue;
                                bestPeak = peak;
                                bestName = proc.ProcessName;
                                bestTitle = proc.MainWindowTitle ?? "";
                            } catch {}
                        }
                    }
                }
                if (!string.IsNullOrEmpty(bestName)) {
                    return bestName + "|" + bestTitle + "|" + bestPeak.ToString("0.000", System.Globalization.CultureInfo.InvariantCulture);
                }
            } catch {}
            return "";
        }
    }

    public class PowerOverlay {
        [DllImport("powrprof.dll", SetLastError = true)]
        public static extern uint PowerSetActiveOverlayScheme(ref Guid OverlaySchemeGuid);
        [DllImport("powrprof.dll", SetLastError = true)]
        public static extern uint PowerGetActualOverlayScheme(out Guid ActualOverlayGuid);

        public static string GetOverlay() {
            Guid g;
            if (PowerGetActualOverlayScheme(out g) == 0) {
                string s = g.ToString().ToLower();
                if (s == "961cc777-2547-4f9d-8174-7d86181b8a7a") return "battery";
                if (s == "ded574b5-45a0-4f42-8737-46345c09c238") return "performance";
                return "balanced";
            }
            return "balanced";
        }
        public static bool SetOverlay(string mode) {
            Guid g;
            if (mode == "battery") g = new Guid("961cc777-2547-4f9d-8174-7d86181b8a7a");
            else if (mode == "performance") g = new Guid("ded574b5-45a0-4f42-8737-46345c09c238");
            else g = Guid.Empty;
            return PowerSetActiveOverlayScheme(ref g) == 0;
        }
    }

    public class WindowHelper {
        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")]
        public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtr")]
        public static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
        [DllImport("kernel32.dll")]
        public static extern bool SetProcessWorkingSetSize(IntPtr hProcess, IntPtr dwMinimumWorkingSetSize, IntPtr dwMaximumWorkingSetSize);

        public static void MakeToolWindow(long hwndVal) {
            try {
                IntPtr h = new IntPtr(hwndVal);
                if (h == IntPtr.Zero) return;
                long ex = GetWindowLongPtr(h, -20).ToInt64();
                ex = (ex | 0x00000080L) & ~0x00040000L;
                SetWindowLongPtr(h, -20, new IntPtr(ex));
            } catch {}
        }

        public static void TrimPid(int pid) {
            try {
                using (var p = Process.GetProcessById(pid)) {
                    SetProcessWorkingSetSize(p.Handle, (IntPtr)(-1), (IntPtr)(-1));
                }
            } catch {}
        }

        public static void MaximizeBrave() {
            MaximizeProcess("brave");
        }

        public static void MaximizeProcess(string procName) {
            try {
                if (string.IsNullOrEmpty(procName)) procName = "brave";
                foreach (var p in Process.GetProcessesByName(procName)) {
                    if (p.MainWindowHandle != IntPtr.Zero) {
                        ShowWindow(p.MainWindowHandle, 3); // SW_MAXIMIZE
                        SetForegroundWindow(p.MainWindowHandle);
                        break;
                    }
                }
            } catch {}
        }
    }
}
"@

$script:AsTaskOp = @([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$script:AsStreamM = @([System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsStream' -and $_.GetParameters().Count -eq 1
})[0]

function script:AwaitWinRT($op, $type) {
    if (-not $op -or -not $script:AsTaskOp) { return $null }
    $t = $script:AsTaskOp.MakeGenericMethod($type).Invoke($null, @($op))
    $t.Wait(1500) | Out-Null
    if ($t.IsCompleted) { return $t.Result }
    return $null
}

try {
    [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
    [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null
    $script:SmtcMgr = AwaitWinRT ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch {
    $script:SmtcMgr = $null
}

$script:ThumbCache = @{}
$script:LastSessionObj = $null
$script:LastActiveAppId = ''

try {
    [void][Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType=WindowsRuntime]
    [void][Windows.UI.Notifications.NotificationKinds, Windows.UI.Notifications, ContentType=WindowsRuntime]
    $script:NotifListener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
    $script:NotifAccess = AwaitWinRT ($script:NotifListener.RequestAccessAsync()) ([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus])
} catch {
    $script:NotifListener = $null
    $script:NotifAccess = 'Denied'
}

function script:Get-SystemNotificationsJson {
    try {
        if (-not $script:NotifListener -or $script:NotifAccess -ne 'Allowed') { return '' }
        $raw = AwaitWinRT ($script:NotifListener.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) ([System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]])
        if (-not $raw -or $raw.Count -eq 0) { return '[]' }
        $list = New-Object System.Collections.ArrayList
        $sorted = @($raw | Sort-Object -Property CreationTime -Descending | Select-Object -First 15)
        foreach ($n in $sorted) {
            $appName = try { $n.AppInfo.DisplayInfo.DisplayName } catch { '' }
            if (-not $appName) { $appName = 'Windows' }
            $texts = @()
            try {
                $binding = $n.Notification.Visual.GetBinding('ToastGeneric')
                if ($binding) {
                    $texts = @($binding.GetTextElements() | ForEach-Object { $_.Text } | Where-Object { $_ -and $_.Trim().Length -gt 0 })
                }
            } catch {}
            $title = if ($texts.Count -ge 1) { $texts[0] } else { '' }
            $body = if ($texts.Count -ge 2) { ($texts[1..($texts.Count - 1)] -join ' — ') } else { '' }
            if (-not $title -and -not $body) { continue }
            $tsMs = try { [long]$n.CreationTime.ToUnixTimeMilliseconds() } catch { [long]([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) }
            [void]$list.Add(@{
                id = 'win-' + $n.Id.ToString()
                app = $appName
                title = $title
                body = $body
                ts = $tsMs
            })
        }
        return (ConvertTo-Json -InputObject @($list) -Compress)
    } catch { return '' }
}

function script:Get-ThumbDataUri($thumbRef, $cacheKey) {
    if ($script:ThumbCache.ContainsKey($cacheKey)) { return $script:ThumbCache[$cacheKey] }
    if (-not $thumbRef) {
        $script:ThumbCache[$cacheKey] = ''
        return ''
    }
    try {
        $stream = AwaitWinRT ($thumbRef.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if (-not $stream -or $stream.Size -gt 360000) { return '' }
        $netStream = $script:AsStreamM.Invoke($null, @($stream))
        $ms = New-Object System.IO.MemoryStream
        $netStream.CopyTo($ms)
        $netStream.Dispose()
        $bytes = $ms.ToArray()
        $ms.Dispose()
        $mime = if ($bytes.Length -ge 4 -and $bytes[0] -eq 137 -and $bytes[1] -eq 80) { 'image/png' } else { 'image/jpeg' }
        $uri = 'data:' + $mime + ';base64,' + [Convert]::ToBase64String($bytes)
        if ($script:ThumbCache.Count -ge 6) { $script:ThumbCache.Clear() }
        $script:ThumbCache[$cacheKey] = $uri
        return $uri
    } catch {
        return ''
    }
}

[System.GC]::Collect()
[WinNative.WindowHelper]::TrimPid([System.Diagnostics.Process]::GetCurrentProcess().Id) | Out-Null

function script:Session-ToObj($s, $audioParts, $audioPeak) {
    try {
        $props = AwaitWinRT ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        $pb = $s.GetPlaybackInfo()
        $tl = $s.GetTimelineProperties()
        $appId = if ($s.SourceAppUserModelId) { $s.SourceAppUserModelId } else { '' }
        $title = if ($props -and $props.Title) { $props.Title } else { '' }
        $artist = if ($props -and $props.Artist) { $props.Artist } else { '' }
        $status = $pb.PlaybackStatus.ToString()
        if (-not $title) { return $null }

        $thumbUri = Get-ThumbDataUri $props.Thumbnail ($appId + '|' + $title + '|' + $artist)
        $kind = 'media'
        if ($appId -match 'Spotify') { $kind = 'spotify' }
        elseif ($appId -match 'Chrome|Brave|Edge|Firefox|Opera' -or $title -match 'YouTube') { $kind = 'youtube' }

        $posSec = [double]$tl.Position.TotalSeconds
        if ($status -eq 'Playing' -and $tl.LastUpdatedTime) {
            $delta = ([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalSeconds
            if ($delta -gt 0 -and $delta -lt 43200) { $posSec += $delta }
        }
        $endSec = [double]$tl.EndTime.TotalSeconds
        if ($endSec -gt 0 -and $posSec -gt $endSec) { $posSec = $endSec }

        $matchingAudio = ($audioParts.Count -ge 3 -and $appId -match [regex]::Escape($audioParts[0]) -and $audioPeak -gt 0.005)
        if ($matchingAudio -and $status -ne 'Playing') { $status = 'Playing' }

        return @{
            title = $title
            artist = if ($artist) { $artist } else { if ($kind -eq 'spotify') { 'Spotify' } else { 'Media' } }
            app = $appId
            status = $status
            pos = [Math]::Round([Math]::Max(0, $posSec), 2)
            end = [Math]::Round([Math]::Max(0, $endSec), 2)
            thumb = $thumbUri
            peak = if ($status -eq 'Playing') { [Math]::Max(0.32, $audioPeak) } else { 0.0 }
            kind = $kind
        }
    } catch { return $null }
}

function script:Get-AllMediaJson {
    try {
        $activeAudio = [WinNative.Audio]::GetActiveAudioSession()
        $audioParts = if ($activeAudio) { $activeAudio.Split('|') } else { @() }
        $audioPeak = if ($audioParts.Count -ge 3) { [double]$audioParts[2] } else { 0.0 }
        $items = New-Object System.Collections.ArrayList

        if ($script:SmtcMgr) {
            $sessions = @($script:SmtcMgr.GetSessions())
            foreach ($s in $sessions) {
                $obj = Session-ToObj $s $audioParts $audioPeak
                if ($obj) { [void]$items.Add($obj) }
            }
        }

        $anySmtcPlaying = $false
        foreach ($it in $items) {
            if ($it.status -eq 'Playing') { $anySmtcPlaying = $true; break }
        }

        if (-not $anySmtcPlaying -and $audioParts.Count -ge 2 -and $audioPeak -gt 0.006) {
            $procName = $audioParts[0]
            $winTitle = $audioParts[1]
            if ($procName -notmatch 'fxsound|audiodg|svchost|droidcam|electron') {
                $cleanTitle = if ($winTitle) { $winTitle -replace ' - YouTube.*$', '' -replace ' - Google Chrome$', '' -replace ' - Brave$', '' -replace ' - Microsoft.*Edge$', '' } else { $procName }
                [void]$items.Add(@{
                    title = $cleanTitle
                    artist = $procName + ' · Active Audio'
                    app = $procName
                    status = 'Playing'
                    pos = 0
                    end = 0
                    thumb = ''
                    peak = $audioPeak
                    kind = if ($winTitle -match 'YouTube') { 'youtube' } else { 'audio' }
                })
            }
        }

        if ($items.Count -eq 0) { return '' }
        return (ConvertTo-Json -InputObject @($items) -Compress)
    } catch { return '' }
}

function script:Invoke-SmtcCommand($cmd, $val, $targetApp) {
    try {
        $s = $null
        if ($script:SmtcMgr) {
            $sessions = @($script:SmtcMgr.GetSessions())
            if ($targetApp) {
                foreach ($cand in $sessions) {
                    if ($cand.SourceAppUserModelId -eq $targetApp -or $cand.SourceAppUserModelId -match [regex]::Escape($targetApp)) {
                        $s = $cand; break
                    }
                }
            }
            if (-not $s) {
                foreach ($cand in $sessions) {
                    if ($cand.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing') { $s = $cand; break }
                }
            }
            if (-not $s) { $s = $script:SmtcMgr.GetCurrentSession() }
            if (-not $s -and $sessions.Count -gt 0) { $s = $sessions[0] }
        }
        if (-not $s) { return $false }
        if ($cmd -eq 'toggle') {
            $st = $s.GetPlaybackInfo().PlaybackStatus.ToString()
            if ($st -eq 'Playing') {
                $r = AwaitWinRT ($s.TryPauseAsync()) ([bool])
            } else {
                $r = AwaitWinRT ($s.TryPlayAsync()) ([bool])
            }
            if ($r -ne $true) {
                $r = AwaitWinRT ($s.TryTogglePlayPauseAsync()) ([bool])
            }
            return ($r -eq $true)
        } elseif ($cmd -eq 'next') {
            $r = AwaitWinRT ($s.TrySkipNextAsync()) ([bool])
            return ($r -eq $true)
        } elseif ($cmd -eq 'prev') {
            $r = AwaitWinRT ($s.TrySkipPreviousAsync()) ([bool])
            return ($r -eq $true)
        } elseif ($cmd -eq 'seek') {
            $ticks = [long]([double]$val * 10000000)
            $r = AwaitWinRT ($s.TryChangePlaybackPositionAsync($ticks)) ([bool])
            return ($r -eq $true)
        }
    } catch {}
    return $false
}
Write-Output "READY"
"""


class PSWorker:
    def __init__(self):
        self.lock = threading.Lock()
        self.proc = subprocess.Popen(
            ["powershell.exe", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "-"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0,
        )
        self.ready = False
        self._init()

    def _init(self):
        with self.lock:
            self.proc.stdin.write(PS_INIT + "\n")
            self.proc.stdin.flush()
            while True:
                line = self.proc.stdout.readline()
                if not line:
                    break
                if line.strip() == "READY":
                    self.ready = True
                    break

    def run(self, cmd):
        if not self.ready:
            return ""
        marker = f"__END_{int(time.time() * 1000000)}__"
        with self.lock:
            try:
                self.proc.stdin.write(f"{cmd}\nWrite-Output '{marker}'\n")
                self.proc.stdin.flush()
                lines = []
                while True:
                    line = self.proc.stdout.readline()
                    if not line:
                        break
                    s = line.rstrip("\r\n")
                    if s == marker:
                        break
                    lines.append(s)
                return "\n".join(lines).strip()
            except Exception:
                return ""


ps = PSWorker()


CF_UNICODETEXT = 13
CF_HDROP = 15
user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32
shell32 = ctypes.windll.shell32
user32.OpenClipboard.argtypes = [wintypes.HWND]
user32.GetClipboardData.argtypes = [wintypes.UINT]
user32.GetClipboardData.restype = wintypes.HANDLE
user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalLock.restype = ctypes.c_void_p
kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
kernel32.GlobalAlloc.restype = wintypes.HGLOBAL
shell32.DragQueryFileW.argtypes = [ctypes.c_void_p, wintypes.UINT, wintypes.LPWSTR, wintypes.UINT]
shell32.DragQueryFileW.restype = wintypes.UINT


def get_clipboard_files():
    paths = []
    if user32.IsClipboardFormatAvailable(CF_HDROP) and user32.OpenClipboard(None):
        try:
            h = user32.GetClipboardData(CF_HDROP)
            if h:
                count = shell32.DragQueryFileW(h, 0xFFFFFFFF, None, 0)
                buf = ctypes.create_unicode_buffer(1024)
                for i in range(count):
                    ln = shell32.DragQueryFileW(h, i, buf, 1024)
                    if ln > 0 and os.path.exists(buf.value):
                        paths.append(buf.value)
        finally:
            user32.CloseClipboard()
    return paths


def set_clipboard_files(paths):
    valid = [p for p in paths if p and os.path.exists(p)]
    if not valid:
        return False
    payload = ("\0".join(valid) + "\0\0").encode("utf-16-le")
    header = struct.pack("<IiiII", 20, 0, 0, 0, 1)
    blob = header + payload
    if user32.OpenClipboard(None):
        try:
            user32.EmptyClipboard()
            h = kernel32.GlobalAlloc(0x0042, len(blob))
            if h:
                ptr = kernel32.GlobalLock(h)
                if ptr:
                    ctypes.memmove(ptr, blob, len(blob))
                    kernel32.GlobalUnlock(h)
                    return bool(user32.SetClipboardData(CF_HDROP, h))
        finally:
            user32.CloseClipboard()
    return False


def get_clipboard_text():
    text = None
    if user32.OpenClipboard(None):
        try:
            if user32.IsClipboardFormatAvailable(CF_UNICODETEXT):
                h = user32.GetClipboardData(CF_UNICODETEXT)
                if h:
                    ptr = kernel32.GlobalLock(h)
                    if ptr:
                        try:
                            text = ctypes.wstring_at(ptr)
                        finally:
                            kernel32.GlobalUnlock(h)
        finally:
            user32.CloseClipboard()
    return text


def set_clipboard_text(text):
    if not text:
        return False
    data = (text + "\0").encode("utf-16-le")
    if user32.OpenClipboard(None):
        try:
            user32.EmptyClipboard()
            h = kernel32.GlobalAlloc(0x0042, len(data))
            if h:
                ptr = kernel32.GlobalLock(h)
                if ptr:
                    ctypes.memmove(ptr, data, len(data))
                    kernel32.GlobalUnlock(h)
                    user32.SetClipboardData(CF_UNICODETEXT, h)
                    return True
        finally:
            user32.CloseClipboard()
    return False


NIGHT_LIGHT_KEY = r"Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate"


def get_night_light():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, NIGHT_LIGHT_KEY, 0, winreg.KEY_READ) as key:
            data, _ = winreg.QueryValueEx(key, "Data")
            if len(data) > 18:
                return data[18] == 0x15
    except Exception:
        pass
    return False


def set_night_light(enable):
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, NIGHT_LIGHT_KEY, 0, winreg.KEY_READ | winreg.KEY_WRITE) as key:
            data, reg_type = winreg.QueryValueEx(key, "Data")
            b = bytearray(data)
            if len(b) > 24:
                is_on = (b[18] == 0x15)
                if bool(enable) == is_on:
                    return True
                if enable and b[18] == 0x13:
                    new_b = bytearray(b[:18]) + bytearray([0x15, 0x00]) + bytearray(b[18:])
                    winreg.SetValueEx(key, "Data", 0, reg_type, bytes(new_b))
                    return True
                elif not enable and b[18] == 0x15:
                    if b[19] == 0x00:
                        new_b = bytearray(b[:18]) + bytearray(b[20:])
                    else:
                        new_b = bytearray(b)
                        new_b[18] = 0x13
                    winreg.SetValueEx(key, "Data", 0, reg_type, bytes(new_b))
                    return True
    except Exception:
        pass
    return False


sound_history = []
initialized_history = False


def get_media_list():
    out = ps.run("Get-AllMediaJson")
    if out:
        try:
            parsed = json.loads(out)
            if isinstance(parsed, dict):
                return [parsed]
            if isinstance(parsed, list):
                return parsed
        except Exception:
            pass
    return []


def get_system_notifications():
    out = ps.run("Get-SystemNotificationsJson")
    if out:
        try:
            parsed = json.loads(out)
            if isinstance(parsed, dict):
                return [parsed]
            if isinstance(parsed, list):
                return parsed
        except Exception:
            pass
    return []


def update_sound_history(items):
    global sound_history, initialized_history
    seen_apps = set()
    blocked = ("fxsound", "fx sound", "audiodg", "svchost", "droidcam")
    items = [
        it for it in items
        if not any(b in (it.get("app") or "").lower() or b in (it.get("title") or "").lower() for b in blocked)
    ]

    # On first poll, skip stale paused Media Player (ZuneMusic) unless it is actively playing
    if not initialized_history:
        initialized_history = True
        items = [
            it for it in items
            if it.get("status") == "Playing" or "zunemusic" not in (it.get("app") or "").lower()
        ]

    # Update already-tracked paused items or append newly discovered items
    for it in items:
        app_id = it.get("app") or it.get("title") or ""
        if not app_id:
            continue
        seen_apps.add(app_id)
        if it.get("status") != "Playing":
            idx = next((i for i, x in enumerate(sound_history) if x.get("app") == app_id), -1)
            if idx >= 0:
                sound_history[idx] = it
            else:
                sound_history.append(it)

    # Mark apps no longer reporting active audio as Paused (keeping them in history)
    for x in sound_history:
        if x.get("app") not in seen_apps and x.get("status") == "Playing":
            x["status"] = "Paused"
            x["peak"] = 0

    # Promote actively Playing items to index 0 (most recent)
    for it in items:
        if it.get("status") == "Playing":
            app_id = it.get("app") or it.get("title") or ""
            sound_history = [x for x in sound_history if x.get("app") != app_id]
            sound_history.insert(0, it)

    sound_history = sound_history[:6]
    return sound_history


def discover_apps():
    apps = [
        {"name": "File Explorer", "target": "explorer.exe", "icon": "folder", "color": "#f59f00"},
        {"name": "Settings", "target": "ms-settings:", "icon": "settings", "color": "#4dabf7"},
        {"name": "Terminal", "target": "wt.exe", "icon": "terminal", "color": "#343a40"},
        {"name": "Calculator", "target": "calc.exe", "icon": "calc", "color": "#228be6"},
        {"name": "Notepad", "target": "notepad.exe", "icon": "note", "color": "#40c057"},
        {"name": "Task Manager", "target": "taskmgr.exe", "icon": "activity", "color": "#fa5252"},
        {"name": "Paint", "target": "mspaint.exe", "icon": "palette", "color": "#e64980"},
        {"name": "Snipping Tool", "target": "ms-screenclip:", "icon": "scissors", "color": "#7950f2"},
    ]
    start_dirs = [
        os.path.join(os.environ.get("ProgramData", r"C:\ProgramData"), r"Microsoft\Windows\Start Menu\Programs"),
        os.path.join(os.environ.get("APPDATA", ""), r"Microsoft\Windows\Start Menu\Programs"),
    ]
    seen = {a["name"].lower() for a in apps}
    preferred = ["Google Chrome", "Microsoft Edge", "Brave", "Visual Studio Code", "Spotify", "Discord", "WhatsApp", "VLC", "OBS Studio", "Steam", "Firefox"]
    for d in start_dirs:
        if not d or not os.path.isdir(d):
            continue
        for root, _, files in os.walk(d):
            for fn in files:
                if fn.lower().endswith(".lnk"):
                    base = fn[:-4]
                    if any(p.lower() in base.lower() for p in preferred) and base.lower() not in seen:
                        seen.add(base.lower())
                        apps.append({
                            "name": base,
                            "target": os.path.join(root, fn),
                            "icon": "app",
                            "color": "#748ffc",
                        })
                        if len(apps) >= 16:
                            return apps
    return apps


def get_wifi_info():
    try:
        stats = psutil.net_if_stats()
        wifi_name = "Wi-Fi"
        is_up = False
        found = False
        for k, v in stats.items():
            if "wi-fi" in k.lower() or "wlan" in k.lower() or "wireless" in k.lower():
                wifi_name = k
                is_up = bool(v.isup)
                found = True
                break
        if not found:
            return {"on": True, "connected": False, "ssid": "", "name": "Wi-Fi"}
        if not is_up:
            return {"on": False, "connected": False, "ssid": "", "name": wifi_name}
        ssid = ps.run(
            "(Get-NetConnectionProfile -InterfaceAlias '*Wi-Fi*' -ErrorAction SilentlyContinue | Select-Object -First 1).Name"
        )
        return {"on": True, "connected": True, "ssid": ssid or "Connected", "name": wifi_name}
    except Exception:
        return {"on": True, "connected": False, "ssid": "", "name": "Wi-Fi"}


def get_bluetooth_on():
    out = ps.run("@(Get-PnpDevice -Class Bluetooth -Status OK -ErrorAction SilentlyContinue).Count")
    try:
        return int(out) > 0
    except Exception:
        return True


def get_audio_devices():
    out = ps.run(
        "Get-CimInstance Win32_SoundDevice | Where-Object {$_.Status -eq 'OK'} | Select-Object -ExpandProperty Name"
    )
    devices = [d.strip() for d in out.splitlines() if d.strip()]
    return devices if devices else ["Speakers (Realtek Audio)"]


def get_gpu_stats():
    try:
        res = subprocess.run(
            ["nvidia-smi", "--query-gpu=utilization.gpu,temperature.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=1.5,
            creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0,
        )
        if res.returncode == 0 and res.stdout.strip():
            parts = res.stdout.strip().splitlines()[0].split(",")
            return int(float(parts[0].strip())), int(float(parts[1].strip()))
    except Exception:
        pass
    return 0, 41


def get_audio_and_brightness():
    out = ps.run(
        "$v = [WinNative.Audio]::GetVolume(); "
        "$m = [WinNative.Audio]::GetMute(); "
        "$b = (Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness; "
        "if ($null -eq $b) { $b = 75 }; "
        "$p = [WinNative.PowerOverlay]::GetOverlay(); "
        "Write-Output \"$v,$m,$b,$p\""
    )
    parts = [x.strip() for x in out.split(",")]
    if len(parts) >= 4:
        try:
            return {
                "volume": int(parts[0]),
                "muted": parts[1].lower() == "true",
                "brightness": int(parts[2]),
                "power_mode": parts[3] if parts[3] in ("battery", "balanced", "performance") else "balanced",
            }
        except Exception:
            pass
    return {"volume": 65, "muted": False, "brightness": 75, "power_mode": "balanced"}


def send_media_key(vk):
    KEYEVENTF_EXTENDEDKEY = 0x0001
    KEYEVENTF_KEYUP = 0x0002
    user32.keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY, 0)
    user32.keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0)


def telemetry_loop():
    last_net = psutil.net_io_counters()
    last_t = time.time()
    last_clip = get_clipboard_text()
    tick = 0
    wifi_cache = get_wifi_info()
    bt_cache = get_bluetooth_on()
    devices_cache = get_audio_devices()
    seen_notif_ids = set()
    notifs_initialized = False
    emit("apps", discover_apps())

    while True:
        try:
            cpu = int(round(psutil.cpu_percent(interval=None)))
            ram = int(round(psutil.virtual_memory().percent))
            now = time.time()
            dt = max(0.2, now - last_t)
            net = psutil.net_io_counters()
            rx = max(0, int((net.bytes_recv - last_net.bytes_recv) / dt))
            tx = max(0, int((net.bytes_sent - last_net.bytes_sent) / dt))
            last_net = net
            last_t = now

            bat = psutil.sensors_battery()
            bat_pct = int(round(bat.percent)) if bat else 100
            plugged = bool(bat.power_plugged) if bat else True

            gpu_pct, gpu_temp = get_gpu_stats() if tick % 2 == 0 else (getattr(telemetry_loop, "lgpu", 0), getattr(telemetry_loop, "ltemp", 41))
            telemetry_loop.lgpu, telemetry_loop.ltemp = gpu_pct, gpu_temp

            ab = get_audio_and_brightness()
            media_items = get_media_list()
            history_now = update_sound_history(media_items)
            smtc_now = history_now[0] if history_now else None

            if tick % 5 == 0:
                wifi_cache = get_wifi_info()
                bt_cache = get_bluetooth_on()
            if tick % 15 == 0:
                devices_cache = get_audio_devices()

            night_light = get_night_light()

            emit("telemetry", {
                "cpu": cpu,
                "gpu": gpu_pct,
                "gpu_temp": gpu_temp,
                "ram": ram,
                "net_rx": rx,
                "net_tx": tx,
                "battery": bat_pct,
                "plugged": plugged,
                "volume": ab["volume"],
                "muted": ab["muted"],
                "brightness": ab["brightness"],
                "power_mode": ab["power_mode"],
                "wifi": wifi_cache,
                "bluetooth": bt_cache,
                "night_light": night_light,
                "audio_devices": devices_cache,
                "smtc": smtc_now,
                "smtc_history": history_now,
            })

            clip = get_clipboard_text()
            if clip and clip != last_clip and len(clip.strip()) > 0:
                last_clip = clip
                emit("clipboard", {"text": clip[:4000], "ts": int(time.time() * 1000)})

            if tick % 2 == 0:
                sys_notifs = get_system_notifications()
                if not notifs_initialized:
                    notifs_initialized = True
                    for sn in sys_notifs:
                        if sn.get("id"):
                            seen_notif_ids.add(sn["id"])
                    if sys_notifs:
                        emit("notif_sync", sys_notifs)
                else:
                    for sn in reversed(sys_notifs):
                        nid = sn.get("id")
                        if nid and nid not in seen_notif_ids:
                            seen_notif_ids.add(nid)
                            emit("notif", sn)
                    if len(seen_notif_ids) > 200:
                        seen_notif_ids = set(list(seen_notif_ids)[-100:])

            if tick % 45 == 0:
                ps.run("[System.GC]::Collect(); [WinNative.WindowHelper]::TrimPid([System.Diagnostics.Process]::GetCurrentProcess().Id) | Out-Null")
                try:
                    kernel32.SetProcessWorkingSetSize(kernel32.GetCurrentProcess(), -1, -1)
                except Exception:
                    pass

            tick += 1
        except Exception as e:
            emit("error", {"message": str(e)})
        time.sleep(0.85)


def handle_command(cmd):
    action = cmd.get("action")
    val = cmd.get("value")
    if action == "set_volume":
        v = max(0, min(100, int(val)))
        ps.run(f"[WinNative.Audio]::SetVolume({v})")
    elif action == "set_mute":
        b = "$true" if bool(val) else "$false"
        ps.run(f"[WinNative.Audio]::SetMute({b})")
    elif action == "set_brightness":
        v = max(0, min(100, int(val)))
        ps.run(
            f"$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1; "
            f"if ($m) {{ Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{{ Timeout = 1; Brightness = [byte]{v} }} | Out-Null }}"
        )
    elif action == "set_power_mode":
        mode = str(val) if val in ("battery", "balanced", "performance") else "balanced"
        ps.run(f"[WinNative.PowerOverlay]::SetOverlay('{mode}') | Out-Null")
    elif action == "set_night_light":
        set_night_light(bool(val))
    elif action == "set_clipboard":
        set_clipboard_text(str(val or ""))
    elif action == "copy_file_drop":
        raw_paths = val if isinstance(val, list) else [val]
        clean_paths = [str(p or "") for p in raw_paths if p]
        if not set_clipboard_files(clean_paths):
            paths = [p.replace("'", "''") for p in clean_paths]
            if paths:
                adds = "; ".join(f"$sc.Add('{p}') | Out-Null" for p in paths)
                ps.run(
                    f"Add-Type -AssemblyName System.Windows.Forms; "
                    f"$sc = New-Object System.Collections.Specialized.StringCollection; "
                    f"{adds}; "
                    f"[System.Windows.Forms.Clipboard]::SetFileDropList($sc)"
                )
    elif action == "get_clip_files":
        paths = get_clipboard_files()
        if not paths:
            raw_out = ps.run(
                "Add-Type -AssemblyName System.Windows.Forms; "
                "if ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) { "
                "[System.Windows.Forms.Clipboard]::GetFileDropList() }"
            )
            if raw_out:
                paths = [ln.strip() for ln in raw_out.splitlines() if ln.strip() and os.path.exists(ln.strip())]
        emit("clip_files", {"reqId": val, "paths": paths})
    elif action == "smtc_action":
        sub = str(val.get("cmd") if isinstance(val, dict) else val)
        arg = val.get("pos", 0) if isinstance(val, dict) else 0
        target = str(val.get("app") or "") if isinstance(val, dict) else ""
        target_esc = target.replace("'", "''")
        ok = ps.run(f"Invoke-SmtcCommand '{sub}' {arg} '{target_esc}'")
        if ok != "True":
            vk_map = {"toggle": 0xB3, "play_pause": 0xB3, "next": 0xB0, "prev": 0xB1}
            if sub in vk_map:
                send_media_key(vk_map[sub])
    elif action == "media_key":
        vk_map = {"play_pause": 0xB3, "next": 0xB0, "prev": 0xB1, "stop": 0xB2}
        if val in vk_map:
            send_media_key(vk_map[val])
    elif action == "open_spotify":
        try:
            os.startfile("spotify:")
        except Exception:
            os.startfile("https://open.spotify.com")
    elif action == "maximize_brave":
        ps.run("[WinNative.WindowHelper]::MaximizeBrave()")
    elif action == "maximize_browser":
        proc = str(val or "brave").replace("'", "").strip()
        if proc.replace("-", "").replace("_", "").isalnum():
            ps.run(f"[WinNative.WindowHelper]::MaximizeProcess('{proc}')")
    elif action == "make_tool_window":
        try:
            hwnd = int(val or 0)
            if hwnd > 0:
                ps.run(f"[WinNative.WindowHelper]::MakeToolWindow({hwnd})")
        except Exception:
            pass
    elif action == "trim_pids":
        if isinstance(val, list):
            cmds = "; ".join(f"[WinNative.WindowHelper]::TrimPid({int(pid)})" for pid in val)
            if cmds:
                ps.run(cmds)
    elif action == "open_ms_settings":
        uri = str(val or "ms-settings:")
        os.startfile(uri)
    elif action == "launch_app":
        target = str(val or "")
        if target:
            try:
                os.startfile(target)
            except Exception:
                subprocess.Popen(target, shell=True)


import atexit


def _cleanup_ps():
    try:
        if ps and ps.proc and ps.proc.poll() is None:
            ps.proc.kill()
    except Exception:
        pass


atexit.register(_cleanup_ps)


def main():
    psutil.cpu_percent(interval=None)
    try:
        kernel32.SetProcessWorkingSetSize(kernel32.GetCurrentProcess(), -1, -1)
    except Exception:
        pass
    t = threading.Thread(target=telemetry_loop, daemon=True)
    t.start()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            cmd = json.loads(line)
            handle_command(cmd)
        except Exception as e:
            emit("error", {"message": str(e)})


if __name__ == "__main__":
    main()
