// Asks Windows whether a screen shows HDR right now, and how bright its normal white is.
using System;
using System.Runtime.InteropServices;

static class Display {
  // Highlights up to about 1000 nits keep their detail, the usual ceiling for HDR games.
  public const float Peak = 1000f / 80f;

  public static bool Read(IntPtr monitor, out float white) {
    white = 1;
    var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
    if (!GetMonitorInfo(monitor, ref info)) return false;
    int paths, modes;
    if (GetDisplayConfigBufferSizes(2, out paths, out modes) != 0) return false;
    byte[] path = new byte[paths * 72], mode = new byte[modes * 64];
    if (QueryDisplayConfig(2, ref paths, path, ref modes, mode, IntPtr.Zero) != 0) return false;
    for (int i = 0; i < paths; i++) {
      // The name of the screen this path belongs to, such as \\.\DISPLAY1.
      if (System.Text.Encoding.Unicode.GetString(Ask(1, 84, path, i * 72), 20, 64).TrimEnd('\0') != info.Name) continue;
      bool on = (BitConverter.ToInt32(Ask(9, 32, path, i * 72 + 20), 20) & 2) != 0;
      int level = BitConverter.ToInt32(Ask(11, 24, path, i * 72 + 20), 20);
      if (on && level > 0) white = level / 1000f;
      return on;
    }
    return false;
  }
  public static bool Bounds(IntPtr monitor, out int left, out int top, out int right, out int bottom) {
    var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
    bool known = GetMonitorInfo(monitor, ref info);
    left = info.Left; top = info.Top; right = info.Right; bottom = info.Bottom;
    return known;
  }
  static byte[] Ask(int kind, int size, byte[] path, int from) {
    var request = new byte[size];
    BitConverter.GetBytes(kind).CopyTo(request, 0);
    BitConverter.GetBytes(size).CopyTo(request, 4);
    Array.Copy(path, from, request, 8, 12);
    if (DisplayConfigGetDeviceInfo(request) != 0) Array.Clear(request, 20, size - 20);
    return request;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct MonitorInfo {
    public int Size, Left, Top, Right, Bottom, WorkLeft, WorkTop, WorkRight, WorkBottom, Flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name;
  }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
  [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(int flags, out int paths, out int modes);
  [DllImport("user32.dll")] static extern int QueryDisplayConfig(int flags, ref int paths, byte[] path, ref int modes, byte[] mode, IntPtr topology);
  [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(byte[] request);
}
