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
Add-Type -Name FsWatch -Namespace Native -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct RECT { public int left, top, right, bottom; }
[StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public int dwFlags; }
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h, int idx);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
[DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
[DllImport("user32.dll")] public static extern bool GetMonitorInfoW(IntPtr m, ref MONITORINFO mi);
[DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, uint a, out RECT r, int s);
[DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);
'@
$skipCls = @('Progman','WorkerW','Shell_TrayWnd','Shell_SecondaryTrayWnd','Windows.UI.Core.CoreWindow','Chrome_WidgetWin_1','MozillaWindowClass','ApplicationFrameWindow','CabinetWClass','CASCADIA_HOSTING_WINDOW_CLASS')
$skipExe = @('chrome','msedge','firefox','opera','opera_gx','brave','vivaldi','arc','waterfox','floorp','zen','explorer','code','devenv','cursor','antigravity','discord','slack','teams','ms-teams','telegram','wechat','qq','line','obs64','vlc','potplayermini64','mpv','windowsterminal','powershell','pwsh','cmd','notepad','spotify','steamwebhelper','electron')
$last = -1
$sb = New-Object System.Text.StringBuilder 128
while ($true) {
  $cur = 0
  try {
    $fg = [Native.FsWatch]::GetForegroundWindow()
    if ($fg -ne [IntPtr]::Zero -and [Native.FsWatch]::IsWindowVisible($fg) -and -not [Native.FsWatch]::IsIconic($fg)) {
      $p = [uint32]0
      [void][Native.FsWatch]::GetWindowThreadProcessId($fg, [ref]$p)
      if ($p -ne 0 -and $p -ne $ownPid) {
        $pname = ''
        try { $pname = (Get-Process -Id $p -ErrorAction Stop).ProcessName.ToLower() } catch {}
        $sb.Length = 0
        [void][Native.FsWatch]::GetClassNameW($fg, $sb, 128)
        if (($skipExe -notcontains $pname) -and ($skipCls -notcontains $sb.ToString())) {
          $q = 0
          if ([Native.FsWatch]::SHQueryUserNotificationState([ref]$q) -eq 0 -and $q -eq 3) {
            $cur = 1
          } else {
            $st = [Native.FsWatch]::GetWindowLongW($fg, -16)
            if (-not ((($st -band 0x00C00000) -eq 0x00C00000) -and (($st -band 0x00040000) -ne 0))) {
              $r = New-Object Native.FsWatch+RECT
              if ([Native.FsWatch]::DwmGetWindowAttribute($fg, 9, [ref]$r, 16) -ne 0) {
                [void][Native.FsWatch]::GetWindowRect($fg, [ref]$r)
              }
              $hm = [Native.FsWatch]::MonitorFromWindow($fg, 2)
              if ($hm -ne [IntPtr]::Zero) {
                $mi = New-Object Native.FsWatch+MONITORINFO
                $mi.cbSize = 40
                if ([Native.FsWatch]::GetMonitorInfoW($hm, [ref]$mi)) {
                  $m = $mi.rcMonitor
                  if ($r.left -le ($m.left + 2) -and $r.top -le ($m.top + 2) -and $r.right -ge ($m.right - 2) -and $r.bottom -ge ($m.bottom - 2)) {
                    $cur = 1
                  }
                }
              }
            }
          }
        }
      }
    }
  } catch {}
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
    proc.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const v = line.trim();
        if (v === '1' || v === '0') onChange(v === '1');
      }
    });
    proc.on('error', () => {
      if (!stopped && fallback) fallback();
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
