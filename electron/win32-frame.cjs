const path = require('node:path');
const {execFile, spawn} = require('node:child_process');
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
// SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_NOOWNERZORDER
// Including SWP_NOACTIVATE prevents stripping from bouncing WM_NCACTIVATE on focus/blur transitions.
const frameFlags = 0x0237;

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
        if clean != style:
            u.SetWindowLongW(hwnd, -16, clean)
            u.SetWindowPos(hwnd, None, 0, 0, 0, 0, ${frameFlags})
`;

const pythonWorkerCode = `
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
owner = w.DWORD()
for line in sys.stdin:
    parts = line.strip().split()
    if not parts:
        continue
    seq = parts[0]
    for raw in parts[1:]:
        hwnd = int(raw)
        if not u.GetWindowThreadProcessId(hwnd, c.byref(owner)) or owner.value != pid:
            continue
        style = u.GetWindowLongW(hwnd, -16)
        if style:
            clean = w.LONG(style & ~${styleMask}).value
            if clean != style:
                u.SetWindowLongW(hwnd, -16, clean)
                u.SetWindowPos(hwnd, None, 0, 0, 0, 0, ${frameFlags})
    sys.stdout.write('OK ' + seq + '\\n')
    sys.stdout.flush()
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
        if (clean != style) {
            SetWindowLongW(hwnd, -16, clean);
            SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, ${frameFlags});
        }
    }
}
`;

const psWorkerScript = `$ErrorActionPreference = 'Stop'
Add-Type -Name PetFrame -Namespace Native -MemberDefinition @'
${nativeCode}
'@
$pidVal = [uint32]${process.pid}
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $parts = $line.Trim() -split '\\s+'
  if ($parts.Length -lt 1 -or [string]::IsNullOrEmpty($parts[0])) { continue }
  $seq = $parts[0]
  for ($i = 1; $i -lt $parts.Length; $i++) {
    [Native.PetFrame]::Strip([IntPtr][long]$parts[$i], $pidVal)
  }
  [Console]::Out.WriteLine("OK $seq")
  [Console]::Out.Flush()
}`;

let pythonMissing = false;
let worker = null;
let workerKind = null; // 'python' | 'powershell'
let workerBuf = '';
let nextSeq = 1;
const pending = new Map();

function rejectAllPending(err) {
  for (const [seq, entry] of pending) {
    clearTimeout(entry.timer);
    pending.delete(seq);
    entry.reject(err);
  }
}

function resetWorker(err) {
  const proc = worker;
  worker = null;
  workerKind = null;
  workerBuf = '';
  if (proc) {
    try { proc.stdin?.end(); } catch {}
    try { proc.kill(); } catch {}
  }
  if (err) rejectAllPending(err);
}

function startWorker(kind) {
  if (typeof spawn !== 'function') return null;
  const exe = kind === 'python'
    ? 'python'
    : path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const args = kind === 'python'
    ? ['-I', '-S', '-u', '-c', pythonWorkerCode, String(process.pid)]
    : ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psWorkerScript];
  const proc = spawn(exe, args, {windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
  worker = proc;
  workerKind = kind;
  workerBuf = '';

  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', chunk => {
    workerBuf += chunk;
    let nl;
    while ((nl = workerBuf.indexOf('\n')) !== -1) {
      const line = workerBuf.slice(0, nl).trim();
      workerBuf = workerBuf.slice(nl + 1);
      if (line.startsWith('OK ')) {
        const seq = line.slice(3).trim();
        const entry = pending.get(seq);
        if (entry) {
          clearTimeout(entry.timer);
          pending.delete(seq);
          entry.resolve();
        }
      }
    }
  });
  proc.on('error', err => {
    if (kind === 'python' && err && err.code === 'ENOENT') pythonMissing = true;
    if (worker === proc) resetWorker(err);
  });
  proc.on('exit', code => {
    if (worker === proc) {
      const err = new Error(`Win32 frame worker (${kind}) exited with code ${code}`);
      resetWorker(err);
    }
  });
  return proc;
}

function runViaWorker(handles) {
  const kind = pythonMissing ? 'powershell' : 'python';
  if (!worker || workerKind !== kind) {
    resetWorker();
    const started = startWorker(kind);
    if (!started) return Promise.reject(Object.assign(new Error('spawn unavailable'), {code: 'NOSPAWN'}));
  }
  const seq = String(nextSeq++);
  const timeoutMs = kind === 'powershell' && nextSeq <= 2 ? 10000 : 2500;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(seq);
      const err = new Error(`Win32 frame worker (${kind}) timed out`);
      resetWorker(err);
      reject(err);
    }, timeoutMs);
    pending.set(seq, {resolve, reject, timer});
    try {
      worker.stdin.write(`${seq} ${handles.join(' ')}\n`);
    } catch (err) {
      clearTimeout(timer);
      pending.delete(seq);
      resetWorker(err);
      reject(err);
    }
  });
}

function warmupFrameWorker() {
  if (process.platform !== 'win32' || typeof spawn !== 'function') return;
  if (!worker) {
    try {
      startWorker(pythonMissing ? 'powershell' : 'python');
    } catch {
      // Fall back on demand
    }
  }
}

function closeFrameWorker() {
  resetWorker();
}

async function stripOneShot(handles) {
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

async function stripWin32Caption(windows) {
  const handles = [];
  for (const win of windows) {
    if (win.isDestroyed()) continue;
    const handle = win.getNativeWindowHandle();
    handles.push(String(handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE()));
  }
  if (!handles.length) return;
  if (typeof spawn === 'function') {
    try {
      await runViaWorker(handles);
      return;
    } catch (err) {
      if (pythonMissing && workerKind !== 'powershell') {
        try {
          await runViaWorker(handles);
          return;
        } catch {
          // Fall through to one-shot fallback
        }
      }
    }
  }
  await stripOneShot(handles);
}

module.exports = {stripWin32Caption, warmupFrameWorker, closeFrameWorker};
