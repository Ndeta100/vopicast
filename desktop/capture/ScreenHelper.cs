// Runs while a window or screen is shared. On an HDR screen it captures the full picture and
// converts it on the graphics card, because ordinary capture cuts every highlight off to white.
// It also notices when a full-screen game closes. It talks to helper.cjs in short lines:
//   out: sdr | ready <width> <height> <key>... | frame <n> | game open <process> <title> | game away |
//        game closed |
//        app <process> | closed | failed <why>
//   in:  fps <n> | opened <key>... and it stops when the input closes, so it never outlives Vopicast.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading;
using ApiInformation = Windows.Foundation.Metadata.ApiInformation;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;

static class ScreenHelper {
  const int Slots = 5;
  static readonly object gate = new object();
  static IntPtr device, context, vertex, convert, measure, sampler, settings, query;
  static readonly IntPtr[] textures = new IntPtr[Slots], targets = new IntPtr[Slots], handles = new IntPtr[Slots];
  static IntPtr small, smallTarget, readback;
  static int width, height, slot, fps = 60;
  static long nextFrame, lastHdr = long.MinValue / 2, nextMeasure;
  static bool measuring;
  static float white = 1, amount;
  static IntPtr vopicast, window, monitor;
  static int owner;
  static GraphicsCaptureItem item;
  static Direct3D11CaptureFramePool pool;
  static GraphicsCaptureSession session;
  static readonly ManualResetEvent done = new ManualResetEvent(false);

  static int Main(string[] args) {
    if (args[0] == "sound") return SoundHelper.Run(int.Parse(args[1]));
    if (args[0] == "usage") return UsageHelper.Run();
    try {
      Console.OutputEncoding = new System.Text.UTF8Encoding(false);
      SetProcessDpiAwarenessContext(new IntPtr(-4));
      if (args[0] == "window") window = new IntPtr(long.Parse(args[1]));
      else monitor = MonitorFromPoint(new Point { X = int.Parse(args[1]), Y = int.Parse(args[2]) }, 0);
      // Never the nearest one instead: nobody chose to show that.
      if (window == IntPtr.Zero && monitor == IntPtr.Zero) throw new Exception("That screen is gone");
      fps = int.Parse(args[args.Length - 2]);
      owner = int.Parse(args[args.Length - 1]);
      vopicast = OpenProcess(0x0040, false, owner);
      if (vopicast == IntPtr.Zero) throw new Exception("Vopicast not found");
      new Thread(Listen) { IsBackground = true }.Start();
      if (window != IntPtr.Zero) Say("app " + Program(window));
      bool capturing = false, told = false;
      do {
        // The brightness of normal white is a slider in Windows, HDR can be switched while
        // sharing, and a window can move to another screen.
        float level;
        bool hdr = Display.Read(window != IntPtr.Zero ? MonitorFromWindow(window, 2) : monitor, out level);
        lock (gate) white = hdr ? level : 1;
        if (hdr && !capturing) { capturing = true; Start(); }
        if (!hdr && !told) Say("sdr");
        told = true;
        if (window == IntPtr.Zero) WatchGame();
        // Windows does not always report this by itself.
        else if (!IsWindow(window)) { Say("closed"); break; }
      } while (!Rest());
      return 0;
    } catch (Exception e) {
      Say("failed " + e.Message.Replace('\r', ' ').Replace('\n', ' '));
      return 1;
    }
  }
  // A second until the next look. A game's window is watched much closer, because the desktop is in
  // view the moment it is gone.
  static bool Rest() {
    for (int i = 0; i < 50; i++) {
      if (done.WaitOne(20)) return true;
      if (game == IntPtr.Zero || away || IsWindow(game)) continue;
      away = true;
      Say("game away");
    }
    return false;
  }
  static void Listen() {
    string line;
    while ((line = Console.In.ReadLine()) != null) {
      int value;
      if (line.StartsWith("fps ") && int.TryParse(line.Substring(4), out value) && value > 0) fps = value;
      // Vopicast has opened the pictures, so its spare keys to them can go.
      if (line.StartsWith("opened"))
        foreach (var key in line.Split(' ')) {
          long number;
          IntPtr none;
          if (long.TryParse(key, out number)) DuplicateHandle(vopicast, new IntPtr(number), IntPtr.Zero, out none, 0, false, 1);
        }
    }
    done.Set();
  }

  // Someone sharing a whole screen shows their desktop the moment their game closes. A game is
  // whatever fills the screen for a while. Only its closing counts, not switching away from it.
  static IntPtr game, filling;
  static int filled, missing;
  static bool away;
  static void WatchGame() {
    var front = GetForegroundWindow();
    bool full = front != IntPtr.Zero && Fills(front);
    filled = full && front == filling ? filled + 1 : 0;
    filling = full ? front : IntPtr.Zero;
    if (game == IntPtr.Zero) {
      if (filled >= 8) { game = front; SayGame(); }
    } else if (IsWindow(game)) missing = 0;
    else if (full) { game = front; missing = 0; SayGame(); } // Many games replace their window while starting.
    else if (++missing >= 2) { game = IntPtr.Zero; missing = 0; away = false; Say("game closed"); }
  }
  static void SayGame() {
    away = false;
    var title = new System.Text.StringBuilder(200);
    GetWindowText(game, title, 200);
    Say("game open " + Program(game) + " " + title.ToString().Replace('\r', ' ').Replace('\n', ' '));
  }
  // Store apps show their window through a program of Windows. The app itself is the window inside.
  static int Program(IntPtr shown) {
    int id;
    GetWindowThreadProcessId(shown, out id);
    var inside = FindWindowEx(shown, IntPtr.Zero, "Windows.UI.Core.CoreWindow", null);
    if (inside != IntPtr.Zero) GetWindowThreadProcessId(inside, out id);
    return id;
  }
  static bool Fills(IntPtr front) {
    int id;
    GetWindowThreadProcessId(front, out id);
    if (id == owner || MonitorFromWindow(front, 2) != monitor) return false;
    var name = new System.Text.StringBuilder(64);
    GetClassName(front, name, 64);
    if (name.ToString() == "Progman" || name.ToString() == "WorkerW") return false;
    Box box, whole;
    return GetWindowRect(front, out box) && Display.Bounds(monitor, out whole.Left, out whole.Top, out whole.Right, out whole.Bottom)
      && box.Left <= whole.Left && box.Top <= whole.Top && box.Right >= whole.Right && box.Bottom >= whole.Bottom;
  }

  static void Say(string line) {
    try { lock (Console.Out) { Console.Out.Write(line + "\n"); Console.Out.Flush(); } } catch (IOException) { done.Set(); }
  }

  static void Start() {
    int level;
    // The card Vopicast draws with, because a picture cannot be shared between two cards.
    IntPtr card = Card();
    Check(D3D11CreateDevice(card, card == IntPtr.Zero ? 1 : 0, IntPtr.Zero, 0x20, null, 0, 7, out device, out level, out context));
    // Pictures arrive on other threads.
    var threads = Ask(device, "9B7E4E00-342C-4106-A19F-4F2704F689F0");
    Fn<SetProtected>(threads, 5)(threads, 1);
    string shader;
    using (var file = new StreamReader(typeof(ScreenHelper).Assembly.GetManifestResourceStream("hdr.hlsl"))) shader = file.ReadToEnd();
    vertex = Shader(shader, "corner", "vs_4_0", 12);
    convert = Shader(shader, "convert", "ps_4_0", 15);
    measure = Shader(shader, "measure", "ps_4_0", 15);
    var smooth = new SamplerDesc { Filter = 0x14, U = 3, V = 3, W = 3, Anisotropy = 1, Compare = 1, MaxLod = float.MaxValue };
    Check(Fn<CreateSampler>(device, 23)(device, ref smooth, out sampler));
    var room = new BufferDesc { Size = 16, Bind = 4 };
    Check(Fn<CreateBuffer>(device, 3)(device, ref room, IntPtr.Zero, out settings));
    var finished = new QueryDesc();
    Check(Fn<CreateQuery>(device, 24)(device, ref finished, out query));
    small = Texture(64, 36, 87, 0x20, 0, 0, 0);
    smallTarget = Target(small);
    readback = Texture(64, 36, 87, 0, 3, 0x20000, 0);

    IntPtr dxgi = Ask(device, "54ec77fa-1377-44e6-8c32-88fd5f44c84c"), wrapped;
    Check(CreateDirect3D11DeviceFromDXGIDevice(dxgi, out wrapped));
    var graphics = (IDirect3DDevice)Marshal.GetObjectForIUnknown(wrapped);
    var interop = (ICaptureInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(GraphicsCaptureItem));
    var kind = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
    var made = window != IntPtr.Zero ? interop.CreateForWindow(window, ref kind) : interop.CreateForMonitor(monitor, ref kind);
    item = (GraphicsCaptureItem)Marshal.GetObjectForIUnknown(made);
    Marshal.Release(made);
    item.Closed += (a, b) => { Say("closed"); done.Set(); };
    var size = item.Size;
    pool = Direct3D11CaptureFramePool.CreateFreeThreaded(graphics, DirectXPixelFormat.R16G16B16A16Float, 2, size);
    pool.FrameArrived += (sender, b) => {
      try {
        lock (gate)
          using (var frame = sender.TryGetNextFrame()) {
            if (frame == null) return;
            var now = frame.ContentSize;
            if (now.Width != size.Width || now.Height != size.Height) {
              if (now.Width < 2 || now.Height < 2) return;
              size = now;
              sender.Recreate(graphics, DirectXPixelFormat.R16G16B16A16Float, 2, size);
              return;
            }
            Take(frame);
          }
      } catch (Exception e) { Say("failed " + e.Message.Replace('\r', ' ').Replace('\n', ' ')); done.Set(); }
    };
    session = pool.CreateCaptureSession(item);
    if (ApiInformation.IsPropertyPresent("Windows.Graphics.Capture.GraphicsCaptureSession", "IsBorderRequired")) HideBorder();
    session.StartCapture();
  }

  // Vopicast moves to another card when the usual one cannot encode video. Nothing means the usual one.
  static IntPtr Card() {
    var wanted = (Environment.GetEnvironmentVariable("VOPICAST_CARD") ?? "").Split(',');
    int high;
    uint low;
    if (wanted.Length != 2 || !int.TryParse(wanted[0], out high) || !uint.TryParse(wanted[1], out low)) return IntPtr.Zero;
    var kind = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
    IntPtr factory, card;
    if (CreateDXGIFactory1(ref kind, out factory) < 0) return IntPtr.Zero;
    IntPtr about = Marshal.AllocHGlobal(320);
    try {
      for (int i = 0; Fn<EnumCards>(factory, 7)(factory, i, out card) == 0; i++) {
        Fn<Describe>(card, 8)(card, about);
        if ((uint)Marshal.ReadInt32(about, 296) == low && Marshal.ReadInt32(about, 300) == high) return card;
        Marshal.Release(card);
      }
      return IntPtr.Zero;
    } finally { Marshal.FreeHGlobal(about); Marshal.Release(factory); }
  }
  delegate int EnumCards(IntPtr factory, int index, out IntPtr card);
  delegate int Describe(IntPtr card, IntPtr about);
  [DllImport("dxgi.dll")] static extern int CreateDXGIFactory1(ref Guid kind, out IntPtr factory);

  // On its own, because older versions of Windows do not know this setting.
  static void HideBorder() { try { session.IsBorderRequired = false; } catch (Exception) { } }

  static void Take(Direct3D11CaptureFrame frame) {
    long now = Stopwatch.GetTimestamp(), period = Stopwatch.Frequency / fps;
    // A 175 Hz game still only sends as many pictures as the stream needs, evenly spaced.
    if (now < nextFrame - period / 8) return;
    nextFrame = now - nextFrame < period ? nextFrame + period : now + period;
    var access = (IDxgiAccess)(object)frame.Surface;
    var id = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
    IntPtr picture = access.GetInterface(ref id), view = IntPtr.Zero;
    try {
      Size(frame.ContentSize.Width, frame.ContentSize.Height);
      Check(Fn<CreateView>(device, 7)(device, picture, IntPtr.Zero, out view));
      Learn(view, now);
      bool hdr = now - lastHdr < Stopwatch.Frequency * 20;
      // Slow enough that nobody sees it happen.
      amount = Math.Max(0, Math.Min(1, amount + (hdr ? 1f : -1f) / fps));
      slot = (slot + 1) % Slots;
      Draw(view, targets[slot], width, height, convert);
      Fn<End>(context, 28)(context, query);
      Fn<Simple>(context, 111)(context);
      // Tell Vopicast only when the card has really finished this picture.
      int ready, spins = 0;
      while (Fn<GetData>(context, 29)(context, query, out ready, 4, 0) == 1 && spins++ < 2000)
        if (spins < 20) Thread.Yield(); else Thread.Sleep(0);
      Say("frame " + slot);
    } finally {
      if (view != IntPtr.Zero) Marshal.Release(view);
      Marshal.Release(picture);
    }
  }
  // Four times a second, look whether anything is brighter than normal white.
  static void Learn(IntPtr view, long now) {
    if (measuring) {
      Mapped data;
      if (Fn<Map>(context, 14)(context, readback, 0, 1, 0x100000, out data) != 0) return;
      int bright = 0;
      for (int y = 0; y < 36; y++) for (int x = 0; x < 64; x++) if (Marshal.ReadByte(data.Data, y * data.Pitch + x * 4) > 127) bright++;
      Fn<Unmap>(context, 15)(context, readback, 0);
      measuring = false;
      if (bright > 2) lastHdr = now;
    }
    if (now < nextMeasure) return;
    nextMeasure = now + Stopwatch.Frequency / 4;
    Draw(view, smallTarget, 64, 36, measure);
    Fn<Copy>(context, 47)(context, readback, small);
    measuring = true;
  }
  static void Draw(IntPtr view, IntPtr target, int w, int h, IntPtr pixel) {
    var values = new[] { white, Math.Max(2f, Display.Peak / white), amount, 0f };
    Fn<Update>(context, 48)(context, settings, 0, IntPtr.Zero, values, 0, 0);
    var area = new Viewport { Width = w, Height = h, Far = 1 };
    Fn<SetOne>(context, 44)(context, 1, ref area);
    Fn<Targets>(context, 33)(context, 1, ref target, IntPtr.Zero);
    Fn<Topology>(context, 24)(context, 4);
    Fn<SetShader>(context, 11)(context, vertex, IntPtr.Zero, 0);
    Fn<SetShader>(context, 9)(context, pixel, IntPtr.Zero, 0);
    Fn<SetMany>(context, 8)(context, 0, 1, ref view);
    Fn<SetMany>(context, 10)(context, 0, 1, ref sampler);
    Fn<SetMany>(context, 16)(context, 0, 1, ref settings);
    Fn<DrawCall>(context, 13)(context, 3, 0);
    IntPtr none = IntPtr.Zero;
    Fn<SetMany>(context, 8)(context, 0, 1, ref none);
    Fn<Targets>(context, 33)(context, 1, ref none, IntPtr.Zero);
  }
  // No larger than a filled 1080p stream can use.
  static void Size(int w, int h) {
    double scale = Math.Min(1, Math.Max(1080.0 / h, 1920.0 / w));
    int nextWidth = Math.Max(2, (int)Math.Round(w * scale) & ~1), nextHeight = Math.Max(2, (int)Math.Round(h * scale) & ~1);
    if (nextWidth == width && nextHeight == height) return;
    width = nextWidth;
    height = nextHeight;
    var line = "ready " + width + " " + height;
    for (int i = 0; i < Slots; i++) {
      if (targets[i] != IntPtr.Zero) { Marshal.Release(targets[i]); Marshal.Release(textures[i]); CloseHandle(handles[i]); }
      // Shared by handle, so Vopicast can read it without a copy.
      textures[i] = Texture(width, height, 87, 0x28, 0, 0, 0x802);
      targets[i] = Target(textures[i]);
      var resource = Ask(textures[i], "30961379-4609-4a41-998e-54fe567ee0c1");
      Check(Fn<Share>(resource, 13)(resource, IntPtr.Zero, 0x80000001, null, out handles[i]));
      Marshal.Release(resource);
      IntPtr theirs;
      if (!DuplicateHandle(GetCurrentProcess(), handles[i], vopicast, out theirs, 0, false, 2)) throw new Exception("Handle not shared");
      line += " " + theirs.ToInt64().ToString(CultureInfo.InvariantCulture);
    }
    Say(line);
  }

  static IntPtr Texture(int w, int h, int format, int bind, int usage, int cpu, int misc) {
    var d = new TextureDesc { Width = w, Height = h, Mips = 1, Array = 1, Format = format, Samples = 1, Usage = usage, Bind = bind, Cpu = cpu, Misc = misc };
    IntPtr made;
    Check(Fn<CreateTexture>(device, 5)(device, ref d, IntPtr.Zero, out made));
    return made;
  }
  static IntPtr Target(IntPtr texture) {
    IntPtr made;
    Check(Fn<CreateView>(device, 9)(device, texture, IntPtr.Zero, out made));
    return made;
  }
  static IntPtr Shader(string text, string entry, string model, int create) {
    IntPtr code, errors, made;
    var bytes = System.Text.Encoding.ASCII.GetBytes(text);
    int result = D3DCompile(bytes, new IntPtr(bytes.Length), null, IntPtr.Zero, IntPtr.Zero, entry, model, 0x8000, 0, out code, out errors);
    if (result != 0) throw new Exception(errors == IntPtr.Zero ? "Shader" : Marshal.PtrToStringAnsi(Fn<Pointer>(errors, 3)(errors)));
    Check(Fn<CreateShader>(device, create)(device, Fn<Pointer>(code, 3)(code), Fn<Pointer>(code, 4)(code), IntPtr.Zero, out made));
    Marshal.Release(code);
    return made;
  }
  static IntPtr Ask(IntPtr thing, string id) {
    var guid = new Guid(id);
    IntPtr found;
    Check(Marshal.QueryInterface(thing, ref guid, out found));
    return found;
  }
  static void Check(int result) { if (result < 0) Marshal.ThrowExceptionForHR(result); }
  // Direct3D is a list of functions behind each pointer. Each one is looked up once.
  static readonly System.Collections.Generic.Dictionary<long, Delegate> known = new System.Collections.Generic.Dictionary<long, Delegate>();
  static T Fn<T>(IntPtr thing, int place) where T : class {
    long address = Marshal.ReadIntPtr(Marshal.ReadIntPtr(thing), place * IntPtr.Size).ToInt64();
    Delegate found;
    lock (known) {
      if (!known.TryGetValue(address, out found) || !(found is T))
        known[address] = found = Marshal.GetDelegateForFunctionPointer(new IntPtr(address), typeof(T));
    }
    return (T)(object)found;
  }

  delegate int SetProtected(IntPtr t, int on);
  delegate int CreateBuffer(IntPtr t, ref BufferDesc d, IntPtr data, out IntPtr made);
  delegate int CreateTexture(IntPtr t, ref TextureDesc d, IntPtr data, out IntPtr made);
  delegate int CreateView(IntPtr t, IntPtr resource, IntPtr desc, out IntPtr made);
  delegate int CreateShader(IntPtr t, IntPtr code, IntPtr length, IntPtr linkage, out IntPtr made);
  delegate int CreateSampler(IntPtr t, ref SamplerDesc d, out IntPtr made);
  delegate int CreateQuery(IntPtr t, ref QueryDesc d, out IntPtr made);
  delegate IntPtr Pointer(IntPtr t);
  delegate void Simple(IntPtr t);
  delegate void SetMany(IntPtr t, int start, int count, ref IntPtr thing);
  delegate void SetShader(IntPtr t, IntPtr shader, IntPtr classes, int count);
  delegate void DrawCall(IntPtr t, int count, int start);
  delegate int Map(IntPtr t, IntPtr resource, int sub, int type, int flags, out Mapped data);
  delegate void Unmap(IntPtr t, IntPtr resource, int sub);
  delegate void Topology(IntPtr t, int kind);
  delegate void End(IntPtr t, IntPtr query);
  delegate int GetData(IntPtr t, IntPtr query, out int data, int size, int flags);
  delegate void Targets(IntPtr t, int count, ref IntPtr target, IntPtr depth);
  delegate void SetOne(IntPtr t, int count, ref Viewport area);
  delegate void Copy(IntPtr t, IntPtr to, IntPtr from);
  delegate void Update(IntPtr t, IntPtr to, int sub, IntPtr box, float[] data, int row, int depth);
  delegate int Share(IntPtr t, IntPtr security, uint access, [MarshalAs(UnmanagedType.LPWStr)] string name, out IntPtr handle);

  [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct BufferDesc { public int Size, Usage, Bind, Cpu, Misc, Stride; }
  [StructLayout(LayoutKind.Sequential)] struct QueryDesc { public int Kind, Misc; }
  [StructLayout(LayoutKind.Sequential)] struct TextureDesc { public int Width, Height, Mips, Array, Format, Samples, Quality, Usage, Bind, Cpu, Misc; }
  [StructLayout(LayoutKind.Sequential)] struct SamplerDesc { public int Filter, U, V, W; public float Bias; public int Anisotropy, Compare; public float B0, B1, B2, B3, MinLod, MaxLod; }
  [StructLayout(LayoutKind.Sequential)] struct Viewport { public float X, Y, Width, Height, Near, Far; }
  [StructLayout(LayoutKind.Sequential)] struct Mapped { public IntPtr Data; public int Pitch, Depth; }

  [ComImport, System.Runtime.InteropServices.Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ICaptureInterop {
    IntPtr CreateForWindow(IntPtr window, ref Guid kind);
    IntPtr CreateForMonitor(IntPtr monitor, ref Guid kind);
  }
  [ComImport, System.Runtime.InteropServices.Guid("A9B3D012-3DF2-4EE3-B8D1-8695F457D3C1"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDxgiAccess { IntPtr GetInterface(ref Guid id); }

  [StructLayout(LayoutKind.Sequential)] struct Box { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Box box);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int id);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, System.Text.StringBuilder name, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, System.Text.StringBuilder title, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string kind, string title);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window, int flags);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point point, int flags);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int id);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern bool DuplicateHandle(IntPtr from, IntPtr handle, IntPtr to, out IntPtr made, int access, bool inherit, int options);
  [DllImport("d3d11.dll")] static extern int D3D11CreateDevice(IntPtr adapter, int driver, IntPtr software, int flags, int[] levels, int count, int sdk, out IntPtr device, out int level, out IntPtr context);
  [DllImport("d3d11.dll")] static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgi, out IntPtr made);
  [DllImport("d3dcompiler_47.dll")] static extern int D3DCompile(byte[] text, IntPtr length, string name, IntPtr defines, IntPtr include, [MarshalAs(UnmanagedType.LPStr)] string entry, [MarshalAs(UnmanagedType.LPStr)] string model, int flags, int effect, out IntPtr code, out IntPtr errors);
}
