# A tiny Direct3D 11 program. It starts in a window, then takes the whole screen for itself the way
# older games do, and leaves by itself. Colours change so a frozen or black recording is noticed.
param([int]$WindowedMs = 7000, [int]$FullscreenMs = 7000)
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @"
using System; using System.Diagnostics; using System.Drawing; using System.Runtime.InteropServices; using System.Windows.Forms;
[StructLayout(LayoutKind.Sequential)] public struct Desc {
  public uint W, H, Num, Den, Format, Order, Scaling, Samples, Quality, Usage, Count; public IntPtr Window; public int Windowed; public uint Effect, Flags; }
public static class ExclusiveGame {
  [DllImport("d3d11.dll")] static extern int D3D11CreateDeviceAndSwapChain(IntPtr a, int type, IntPtr b, uint flags, IntPtr c, uint n, uint sdk, ref Desc d, out IntPtr swap, out IntPtr device, out int level, out IntPtr context);
  delegate int Present(IntPtr t, uint sync, uint flags);
  delegate int GetBuffer(IntPtr t, uint i, ref Guid id, out IntPtr o);
  delegate int SetFull(IntPtr t, int on, IntPtr output);
  delegate int GetFull(IntPtr t, out int on, IntPtr output);
  delegate int Resize(IntPtr t, uint n, uint w, uint h, uint f, uint flags);
  delegate int MakeView(IntPtr t, IntPtr r, IntPtr d, out IntPtr v);
  delegate void Clear(IntPtr t, IntPtr v, float[] c);
  static T Call<T>(IntPtr o, int i) { return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(o), i * IntPtr.Size), typeof(T)); }
  public static void Run(int windowed, int full) {
    var form = new Form { Text = "Vopicast exclusive test", ClientSize = new Size(1280, 720), StartPosition = FormStartPosition.CenterScreen };
    form.Show(); form.Activate();
    var area = Screen.PrimaryScreen.Bounds;
    var d = new Desc { W = (uint)area.Width, H = (uint)area.Height, Format = 28, Samples = 1, Usage = 0x20, Count = 1, Window = form.Handle, Windowed = 1 };
    IntPtr swap, device, context, buffer, view; int level;
    Marshal.ThrowExceptionForHR(D3D11CreateDeviceAndSwapChain(IntPtr.Zero, 1, IntPtr.Zero, 0, IntPtr.Zero, 0, 7, ref d, out swap, out device, out level, out context));
    Func<IntPtr> target = () => { var id = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
      Marshal.ThrowExceptionForHR(Call<GetBuffer>(swap, 9)(swap, 0, ref id, out buffer));
      Marshal.ThrowExceptionForHR(Call<MakeView>(device, 9)(device, buffer, IntPtr.Zero, out view)); Marshal.Release(buffer); return view; };
    view = target(); var clock = Stopwatch.StartNew(); bool exclusive = false; long next = windowed; int tries = 0;
    var colours = new[] { new float[] { .9f, .1f, .1f, 1 }, new float[] { .1f, .8f, .2f, 1 }, new float[] { .1f, .3f, .9f, 1 } };
    while (clock.ElapsedMilliseconds < windowed + full && form.Visible) {
      Application.DoEvents();
      if (!exclusive && clock.ElapsedMilliseconds > next) {
        form.Activate(); Marshal.Release(view);
        int hr = Call<SetFull>(swap, 10)(swap, 1, IntPtr.Zero); int on;
        Call<Resize>(swap, 13)(swap, 0, 0, 0, 0, 0); view = target();
        Call<GetFull>(swap, 11)(swap, out on, IntPtr.Zero);
        // Windows can say no for a moment. Games ask again, so this does too.
        exclusive = on == 1; next += 500; tries++;
        Console.WriteLine("exclusive " + on + " result " + hr.ToString("x") + " try " + tries); }
      Call<Clear>(context, 50)(context, view, colours[(clock.ElapsedMilliseconds / 400) % 3]);
      Call<Present>(swap, 8)(swap, 1, 0); }
    Call<SetFull>(swap, 10)(swap, 0, IntPtr.Zero);
  }
}
"@
[ExclusiveGame]::Run($WindowedMs, $FullscreenMs)
