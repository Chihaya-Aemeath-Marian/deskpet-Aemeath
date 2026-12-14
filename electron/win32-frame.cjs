const path = require('node:path');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const run = promisify(execFile);

// Exact v1.0 proven Win32 caption strip: clears WS_CAPTION, WS_SYSMENU,
// WS_THICKFRAME, WS_MINIMIZEBOX, WS_MAXIMIZEBOX without touching DWM margins
// (touching DwmExtendFrameIntoClientArea breaks Chromium transparent alpha!).
const WS_BORDER = 0x00800000, WS_DLGFRAME = 0x00400000;
const WS_CAPTION = WS_BORDER | WS_DLGFRAME;
const WS_SYSMENU = 0x00080000, WS_THICKFRAME = 0x00040000;
const WS_MINIMIZEBOX = 0x00020000, WS_MAXIMIZEBOX = 0x00010000;
const styleMask = WS_CAPTION | WS_SYSMENU | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX;
const frameFlags = 0x0027; // SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER

const pythonCode = `
import ctypes as c
import sys
from ctypes import wintypes as w

u = c.WinDLL('user32', use_last_error=True)
u.GetWindowThreadProcessId.argtypes = [w.HWND, c.POINTER(w.DWORD)]
u.GetWindowThreadProcessId.restype = w.DWORD
u.GetWindowLongW.argtypes = [w.HWND, c.c_int]
u.GetWindowLongW.restype = w.LONG
u.SetWindowLongW.argtypes = [w.HWND, c.c_int, w.LONG]
u.SetWindowLongW.restype = w.LONG
u.SetWindowPos.argtypes = [w.HWND, w.HWND, c.c_int, c.c_int, c.c_int, c.c_int, w.UINT]
u.SetWindowPos.restype = w.BOOL

pid = int(sys.argv[1])
for hwnd in map(int, sys.argv[2:]):
    owner = w.DWORD()
    if not u.GetWindowThreadProcessId(hwnd, c.byref(owner)) or owner.value != pid:
        continue
    style = u.GetWindowLongW(hwnd, -16)
    if style:
        clean = w.LONG(style & ~${styleMask}).value
        u.SetWindowLongW(hwnd, -16, clean)
        u.SetWindowPos(hwnd, None, 0, 0, 0, 0, ${frameFlags})
`;

const nativeCode = `
[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint owner);
[DllImport("user32.dll", SetLastError=true)] static extern int GetWindowLongW(IntPtr hwnd, int index);
[DllImport("user32.dll", SetLastError=true)] static extern int SetWindowLongW(IntPtr hwnd, int index, int value);
[DllImport("user32.dll", SetLastError=true)] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);

public static void Strip(IntPtr hwnd, uint pid) {
    uint owner;
    if (GetWindowThreadProcessId(hwnd, out owner) == 0 || owner != pid) return;
    int style = GetWindowLongW(hwnd, -16);
    if (style != 0) {
        int clean = style & ~${styleMask};
        SetWindowLongW(hwnd, -16, clean);
        SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, ${frameFlags});
    }
}
`;

let pythonMissing = false;
async function stripWin32Caption(windows) {
  const handles = [];
  for (const win of windows) {
    if (win.isDestroyed()) continue;
    const handle = win.getNativeWindowHandle();
    handles.push(String(handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE()));
  }
  if (!handles.length) return;
  if (!pythonMissing) {
    try {
      await run('python', ['-I', '-S', '-c', pythonCode, String(process.pid), ...handles],
        {windowsHide:true, timeout:2500});
      return;
    } catch (err) {
      pythonMissing = err.code === 'ENOENT';
      if (!pythonMissing) console.warn('Win32 frame helper falling back to PowerShell', err.code);
    }
  }
  const calls = handles.map(hwnd => `[Native.PetFrame]::Strip([IntPtr][long]${hwnd}, [uint32]${process.pid})`);
  const script = `$ErrorActionPreference = 'Stop'
Add-Type -Name PetFrame -Namespace Native -MemberDefinition @'
${nativeCode}
'@
${calls.join('\n')}`;
  const exe = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  await run(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
    {windowsHide:true, timeout:10000});
}

module.exports = {stripWin32Caption};
