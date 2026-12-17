const path = require('node:path');
const {spawn} = require('node:child_process');

// Lightweight Win10/Win11 foreground GAME fullscreen detector.
// Detects both exclusive Direct3D fullscreen and borderless/windowed-fullscreen
// games while ignoring browsers, terminals, editors, chat apps, and desktop shell.
const pyWatcher = `
import ctypes as c
import os
import sys
import time
from ctypes import wintypes as w

u = c.WinDLL('user32')
dwm = c.WinDLL('dwmapi')
k32 = c.WinDLL('kernel32')
shell = c.WinDLL('shell32')

class RECT(c.Structure):
    _fields_ = [('left', c.c_long), ('top', c.c_long), ('right', c.c_long), ('bottom', c.c_long)]

class MONITORINFO(c.Structure):
    _fields_ = [('cbSize', w.DWORD), ('rcMonitor', RECT), ('rcWork', RECT), ('dwFlags', w.DWORD)]

u.GetForegroundWindow.restype = w.HWND
u.GetWindowThreadProcessId.argtypes = [w.HWND, c.POINTER(w.DWORD)]
u.GetWindowThreadProcessId.restype = w.DWORD
u.IsWindowVisible.argtypes = [w.HWND]
u.IsWindowVisible.restype = w.BOOL
u.IsIconic.argtypes = [w.HWND]
u.IsIconic.restype = w.BOOL
u.GetClassNameW.argtypes = [w.HWND, w.LPWSTR, c.c_int]
u.GetClassNameW.restype = c.c_int
u.GetWindowLongW.argtypes = [w.HWND, c.c_int]
u.GetWindowLongW.restype = w.LONG
u.GetWindowRect.argtypes = [w.HWND, c.POINTER(RECT)]
u.GetWindowRect.restype = w.BOOL
u.MonitorFromWindow.argtypes = [w.HWND, w.DWORD]
u.MonitorFromWindow.restype = w.HMONITOR
u.GetMonitorInfoW.argtypes = [w.HMONITOR, c.POINTER(MONITORINFO)]
u.GetMonitorInfoW.restype = w.BOOL
dwm.DwmGetWindowAttribute.argtypes = [w.HWND, w.DWORD, c.c_void_p, w.DWORD]
dwm.DwmGetWindowAttribute.restype = w.LONG
k32.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
k32.OpenProcess.restype = w.HANDLE
k32.QueryFullProcessImageNameW.argtypes = [w.HANDLE, w.DWORD, w.LPWSTR, c.POINTER(w.DWORD)]
k32.QueryFullProcessImageNameW.restype = w.BOOL
k32.CloseHandle.argtypes = [w.HANDLE]
k32.CloseHandle.restype = w.BOOL
shell.SHQueryUserNotificationState.argtypes = [c.POINTER(c.c_int)]
shell.SHQueryUserNotificationState.restype = w.LONG

SKIP_CLASSES = {
    'Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd',
    'Windows.UI.Core.CoreWindow', 'Chrome_WidgetWin_1', 'MozillaWindowClass',
    'ApplicationFrameWindow', 'CabinetWClass', 'CASCADIA_HOSTING_WINDOW_CLASS'
}
NON_GAME_EXES = {
    'chrome.exe', 'msedge.exe', 'firefox.exe', 'opera.exe', 'opera_gx.exe',
    'brave.exe', 'vivaldi.exe', 'arc.exe', 'waterfox.exe', 'floorp.exe', 'zen.exe',
    'explorer.exe', 'searchhost.exe', 'startmenuexperiencehost.exe', 'shellexperiencehost.exe',
    'code.exe', 'devenv.exe', 'cursor.exe', 'antigravity.exe', 'idea64.exe', 'pycharm64.exe',
    'discord.exe', 'slack.exe', 'teams.exe', 'ms-teams.exe', 'telegram.exe', 'wechat.exe', 'qq.exe', 'line.exe',
    'obs64.exe', 'vlc.exe', 'potplayermini64.exe', 'potplayermini.exe', 'mpv.exe',
    'windowsterminal.exe', 'powershell.exe', 'pwsh.exe', 'cmd.exe', 'notepad.exe', 'notepad++.exe',
    'spotify.exe', 'steamwebhelper.exe', 'electron.exe'
}

WS_CAPTION = 0x00C00000
WS_THICKFRAME = 0x00040000
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
own_pid = int(sys.argv[1])
cls_buf = c.create_unicode_buffer(128)
exe_buf = c.create_unicode_buffer(512)
last = None

def get_exe_name(pid_val):
    h = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid_val)
    if not h:
        return ''
    try:
        sz = w.DWORD(512)
        if k32.QueryFullProcessImageNameW(h, 0, exe_buf, c.byref(sz)):
            return os.path.basename(exe_buf.value).lower()
        return ''
    finally:
        k32.CloseHandle(h)

def is_fullscreen_game():
    fg = u.GetForegroundWindow()
    if not fg or not u.IsWindowVisible(fg) or u.IsIconic(fg):
        return False
    pid = w.DWORD()
    u.GetWindowThreadProcessId(fg, c.byref(pid))
    if not pid.value or pid.value == own_pid:
        return False
    exe = get_exe_name(pid.value)
    if exe in NON_GAME_EXES:
        return False
    n = u.GetClassNameW(fg, cls_buf, 128)
    if n > 0 and cls_buf.value in SKIP_CLASSES:
        return False

    # 1. Official Windows Direct3D exclusive fullscreen signal
    quns = c.c_int(0)
    if shell.SHQueryUserNotificationState(c.byref(quns)) == 0 and quns.value == 3:
        return True

    # 2. Borderless / windowed-fullscreen game: covers full monitor AND has no standard titlebar+resizable frame
    style = u.GetWindowLongW(fg, -16)
    if (style & WS_CAPTION) == WS_CAPTION and (style & WS_THICKFRAME):
        return False

    rect = RECT()
    if dwm.DwmGetWindowAttribute(fg, 9, c.byref(rect), c.sizeof(rect)) != 0:
        if not u.GetWindowRect(fg, c.byref(rect)):
            return False
    hmon = u.MonitorFromWindow(fg, 2)
    if not hmon:
        return False
    mi = MONITORINFO()
    mi.cbSize = c.sizeof(MONITORINFO)
    if not u.GetMonitorInfoW(hmon, c.byref(mi)):
        return False
    m = mi.rcMonitor
    return (rect.left <= m.left + 2 and rect.top <= m.top + 2 and
            rect.right >= m.right - 2 and rect.bottom >= m.bottom - 2)

while True:
    try:
        cur = 1 if is_fullscreen_game() else 0
        if cur != last:
            last = cur
            sys.stdout.write(str(cur) + '\\n')
            sys.stdout.flush()
    except Exception:
        pass
    time.sleep(1.5)
`;

const psWatcher = `
$ownPid = [uint32]$args[0]
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace Native {
public static class FsWatch {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public int dwFlags; }

  [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] private static extern int GetWindowLongW(IntPtr h, int idx);
  [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] private static extern bool GetMonitorInfoW(IntPtr m, ref MONITORINFO mi);
  [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr h, uint a, out RECT r, int s);
  [DllImport("shell32.dll")] private static extern int SHQueryUserNotificationState(out int state);
  [DllImport("kernel32.dll", SetLastError=true)] private static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] private static extern bool QueryFullProcessImageNameW(IntPtr h, uint flags, StringBuilder buf, ref uint size);
  [DllImport("kernel32.dll", SetLastError=true)] private static extern bool CloseHandle(IntPtr h);

  private static readonly StringBuilder ClsBuf = new StringBuilder(128);
  private static readonly StringBuilder ExeBuf = new StringBuilder(512);
  private static readonly HashSet<string> SkipCls = new HashSet<string>(StringComparer.Ordinal) {
    "Progman","WorkerW","Shell_TrayWnd","Shell_SecondaryTrayWnd","Windows.UI.Core.CoreWindow",
    "Chrome_WidgetWin_1","MozillaWindowClass","ApplicationFrameWindow","CabinetWClass","CASCADIA_HOSTING_WINDOW_CLASS"
  };
  private static readonly HashSet<string> SkipExe = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
    "chrome.exe","msedge.exe","firefox.exe","opera.exe","opera_gx.exe","brave.exe","vivaldi.exe","arc.exe","waterfox.exe","floorp.exe","zen.exe",
    "explorer.exe","searchhost.exe","startmenuexperiencehost.exe","shellexperiencehost.exe",
    "code.exe","devenv.exe","cursor.exe","antigravity.exe","idea64.exe","pycharm64.exe",
    "discord.exe","slack.exe","teams.exe","ms-teams.exe","telegram.exe","wechat.exe","qq.exe","line.exe",
    "obs64.exe","vlc.exe","potplayermini64.exe","potplayermini.exe","mpv.exe",
    "windowsterminal.exe","powershell.exe","pwsh.exe","cmd.exe","notepad.exe","notepad++.exe",
    "spotify.exe","steamwebhelper.exe","electron.exe"
  };

  public static int IsFullscreenGame(uint ownPid) {
    IntPtr fg = GetForegroundWindow();
    if (fg == IntPtr.Zero || !IsWindowVisible(fg) || IsIconic(fg)) return 0;
    uint pid = 0;
    GetWindowThreadProcessId(fg, out pid);
    if (pid == 0 || pid == ownPid) return 0;
    ClsBuf.Length = 0;
    int cn = GetClassNameW(fg, ClsBuf, 128);
    if (cn > 0 && SkipCls.Contains(ClsBuf.ToString())) return 0;
    IntPtr hp = OpenProcess(0x1000, false, pid);
    if (hp != IntPtr.Zero) {
      try {
        ExeBuf.Length = 0;
        uint sz = 512;
        if (QueryFullProcessImageNameW(hp, 0, ExeBuf, ref sz)) {
          string exe = Path.GetFileName(ExeBuf.ToString());
          if (SkipExe.Contains(exe)) return 0;
        }
      } finally {
        CloseHandle(hp);
      }
    }
    int q = 0;
    if (SHQueryUserNotificationState(out q) == 0 && q == 3) return 1;
    int st = GetWindowLongW(fg, -16);
    if ((st & 0x00C00000) == 0x00C00000 && (st & 0x00040000) != 0) return 0;
    RECT r;
    if (DwmGetWindowAttribute(fg, 9, out r, 16) != 0) {
      if (!GetWindowRect(fg, out r)) return 0;
    }
    IntPtr hm = MonitorFromWindow(fg, 2);
    if (hm == IntPtr.Zero) return 0;
    MONITORINFO mi = new MONITORINFO();
    mi.cbSize = 40;
    if (!GetMonitorInfoW(hm, ref mi)) return 0;
    RECT m = mi.rcMonitor;
    return (r.left <= m.left + 2 && r.top <= m.top + 2 && r.right >= m.right - 2 && r.bottom >= m.bottom - 2) ? 1 : 0;
  }
}
}
'@
$last = -1
while ($true) {
  $cur = 0
  try { $cur = [Native.FsWatch]::IsFullscreenGame($ownPid) } catch {}
  if ($cur -ne $last) { $last = $cur; [Console]::Out.WriteLine($cur); [Console]::Out.Flush() }
  Start-Sleep -Milliseconds 1500
}
`;

function startFullscreenWatch(onChange) {
  if (process.platform !== 'win32') return () => {};
  let child = null;
  let stopped = false;

  const attach = (proc, fallback) => {
    child = proc;
    let buf = '';
    let fellBack = false;
    const triggerFallback = () => {
      if (stopped || fellBack || !fallback) return;
      fellBack = true;
      fallback();
    };
    proc.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const v = line.trim();
        if (v === '1' || v === '0') onChange(v === '1');
      }
    });
    proc.on('error', triggerFallback);
    proc.on('exit', (code) => {
      if (!stopped && code !== 0) triggerFallback();
    });
  };

  const launchPowerShell = () => {
    if (stopped) return;
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const proc = spawn(
      exe,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psWatcher, String(process.pid)],
      {windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']}
    );
    attach(proc, null);
  };

  try {
    const proc = spawn('python', ['-u', '-I', '-S', '-c', pyWatcher, String(process.pid)], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore']
    });
    attach(proc, launchPowerShell);
  } catch {
    launchPowerShell();
  }

  return () => {
    stopped = true;
    if (child && !child.killed) {
      try { child.kill(); } catch {}
    }
    child = null;
  };
}

module.exports = {startFullscreenWatch};
