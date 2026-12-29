// Records the sound of one program and everything it started, and nothing else on the PC.
// Started as: screen-helper.exe sound <process>. Writes 48 kHz stereo samples to its output, and
// stops when its input closes, so it never outlives Vopicast.
using System;
using System.Runtime.InteropServices;
using System.Threading;

static class SoundHelper {
  const int Rate = 48000, FrameBytes = 8;

  public static int Run(int process) {
    try {
      using (var output = Console.OpenStandardOutput()) {
        new Thread(() => { while (Console.In.ReadLine() != null) { } Environment.Exit(0); }) { IsBackground = true }.Start();
        Record(process, output);
      }
      return 0;
    } catch (Exception e) { Console.Error.WriteLine(e); return 1; }
  }

  static void Record(int process, System.IO.Stream output) {
    var client = Open(process);
    var ready = new AutoResetEvent(false);
    // 32-bit float, two channels.
    var format = new Format { Tag = 3, Channels = 2, Rate = Rate, BytesPerSecond = Rate * FrameBytes, Block = FrameBytes, Bits = 32 };
    // Loopback, wake on data, and let Windows convert to the format above.
    Check(client.Initialize(0, unchecked((int)0x88060000), 200000, 0, ref format, IntPtr.Zero));
    Check(client.SetEventHandle(ready.SafeWaitHandle.DangerousGetHandle()));
    var id = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
    object service;
    Check(client.GetService(ref id, out service));
    var capture = (ICapture)service;
    Check(client.Start());
    var buffer = new byte[Rate * FrameBytes / 10];
    while (true) {
      ready.WaitOne(200);
      int frames, used = 0;
      while (capture.GetNextPacketSize(out frames) == 0 && frames > 0) {
        IntPtr data;
        int count, flags;
        long device, clock;
        if (capture.GetBuffer(out data, out count, out flags, out device, out clock) != 0) break;
        int bytes = count * FrameBytes;
        if (used + bytes > buffer.Length) { output.Write(buffer, 0, used); used = 0; }
        if (bytes > buffer.Length) buffer = new byte[bytes];
        // Marked as silent, so the memory itself may hold anything.
        if ((flags & 2) != 0) Array.Clear(buffer, used, bytes);
        else Marshal.Copy(data, buffer, used, bytes);
        used += bytes;
        capture.ReleaseBuffer(count);
      }
      if (used == 0) continue;
      output.Write(buffer, 0, used);
      output.Flush();
    }
  }

  static IClient Open(int process) {
    IntPtr settings = Marshal.AllocHGlobal(12), variant = Marshal.AllocHGlobal(24);
    try {
      Marshal.WriteInt32(settings, 0, 1); // One program instead of a device
      Marshal.WriteInt32(settings, 4, process);
      Marshal.WriteInt32(settings, 8, 0); // Together with the programs it started
      for (int i = 0; i < 24; i += 4) Marshal.WriteInt32(variant, i, 0);
      Marshal.WriteInt16(variant, 0, 65);
      Marshal.WriteInt32(variant, 8, 12);
      Marshal.WriteIntPtr(variant, 16, settings);
      var id = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
      var waiting = new Waiting();
      IOperation operation;
      Check(ActivateAudioInterfaceAsync("VAD\\Process_Loopback", ref id, variant, waiting, out operation));
      if (!waiting.Done.WaitOne(5000)) throw new Exception("No answer");
      int result;
      object made;
      Check(operation.GetActivateResult(out result, out made));
      Check(result);
      return (IClient)made;
    } finally {
      Marshal.FreeHGlobal(settings);
      Marshal.FreeHGlobal(variant);
    }
  }
  static void Check(int result) { if (result < 0) Marshal.ThrowExceptionForHR(result); }

  // Windows answers on a thread of its own, and only talks to objects that say they allow it.
  class Waiting : ICompleted, IAgile {
    public readonly ManualResetEvent Done = new ManualResetEvent(false);
    public void ActivateCompleted(IOperation operation) { Done.Set(); }
  }

  [StructLayout(LayoutKind.Sequential, Pack = 2)]
  struct Format { public short Tag, Channels; public int Rate, BytesPerSecond; public short Block, Bits, Extra; }

  [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ICompleted { void ActivateCompleted(IOperation operation); }
  [ComImport, Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAgile { }
  [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IOperation { [PreserveSig] int GetActivateResult(out int result, [MarshalAs(UnmanagedType.IUnknown)] out object made); }
  [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IClient {
    [PreserveSig] int Initialize(int share, int flags, long duration, long period, ref Format format, IntPtr session);
    [PreserveSig] int GetBufferSize(out int frames);
    [PreserveSig] int GetStreamLatency(out long latency);
    [PreserveSig] int GetCurrentPadding(out int frames);
    [PreserveSig] int IsFormatSupported(int share, ref Format format, out IntPtr closest);
    [PreserveSig] int GetMixFormat(out IntPtr format);
    [PreserveSig] int GetDevicePeriod(out long usual, out long least);
    [PreserveSig] int Start();
    [PreserveSig] int Stop();
    [PreserveSig] int Reset();
    [PreserveSig] int SetEventHandle(IntPtr handle);
    [PreserveSig] int GetService(ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object service);
  }
  [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ICapture {
    [PreserveSig] int GetBuffer(out IntPtr data, out int frames, out int flags, out long device, out long clock);
    [PreserveSig] int ReleaseBuffer(int frames);
    [PreserveSig] int GetNextPacketSize(out int frames);
  }
  [DllImport("mmdevapi.dll", ExactSpelling = true)]
  static extern int ActivateAudioInterfaceAsync([MarshalAs(UnmanagedType.LPWStr)] string device, ref Guid id, IntPtr settings, ICompleted handler, out IOperation operation);
}
