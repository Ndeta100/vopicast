// Says how busy the graphics card is, for the stream report. Started as: screen-helper.exe usage.
// Answers each line on its input with a percentage, or -1 when Windows does not know, and stops when
// its input closes. Between two questions it does nothing at all.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;

static class UsageHelper {
  const uint Double = 0x200, MoreData = 0x800007D2;

  public static int Run() {
    IntPtr query, counter;
    // English names work on every Windows language.
    bool ready = PdhOpenQuery(null, IntPtr.Zero, out query) == 0
      & PdhAddEnglishCounter(query, @"\GPU Engine(*)\Utilization Percentage", IntPtr.Zero, out counter) == 0;
    // The use since the last question needs a first reading to compare with.
    if (ready) PdhCollectQueryData(query);
    while (Console.In.ReadLine() != null) {
      double busy = ready && PdhCollectQueryData(query) == 0 ? Busiest(counter) : -1;
      Console.Out.WriteLine(Math.Round(busy, 1).ToString(CultureInfo.InvariantCulture));
      Console.Out.Flush();
    }
    return 0;
  }

  // Every program has a row for each part of the card. The busiest drawing part says how full it is.
  static double Busiest(IntPtr counter) {
    uint size = 0, count;
    if (PdhGetFormattedCounterArray(counter, Double, ref size, out count, IntPtr.Zero) != MoreData) return -1;
    IntPtr memory = Marshal.AllocHGlobal((int)size);
    try {
      if (PdhGetFormattedCounterArray(counter, Double, ref size, out count, memory) != 0) return -1;
      var parts = new Dictionary<string, double>();
      for (int i = 0; i < count; i++) {
        var item = (Item)Marshal.PtrToStructure(memory + i * Marshal.SizeOf(typeof(Item)), typeof(Item));
        string name = Marshal.PtrToStringUni(item.Name);
        int at = name.IndexOf("luid_", StringComparison.Ordinal);
        // 0 and 1 are the two kinds of valid data.
        if (item.Status > 1 || at < 0 || !name.EndsWith("engtype_3D", StringComparison.Ordinal)) continue;
        string part = name.Substring(at);
        double sum;
        parts.TryGetValue(part, out sum);
        parts[part] = sum + item.Value;
      }
      double most = -1;
      foreach (double value in parts.Values) most = Math.Max(most, value);
      return Math.Min(100, most);
    } finally { Marshal.FreeHGlobal(memory); }
  }

  [StructLayout(LayoutKind.Explicit)]
  struct Item {
    [FieldOffset(0)] public IntPtr Name;
    [FieldOffset(8)] public uint Status;
    [FieldOffset(16)] public double Value;
  }
  [DllImport("pdh.dll", CharSet = CharSet.Unicode, EntryPoint = "PdhOpenQueryW")]
  static extern uint PdhOpenQuery(string source, IntPtr data, out IntPtr query);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode, EntryPoint = "PdhAddEnglishCounterW")]
  static extern uint PdhAddEnglishCounter(IntPtr query, string path, IntPtr data, out IntPtr counter);
  [DllImport("pdh.dll")]
  static extern uint PdhCollectQueryData(IntPtr query);
  [DllImport("pdh.dll", EntryPoint = "PdhGetFormattedCounterArrayW")]
  static extern uint PdhGetFormattedCounterArray(IntPtr counter, uint format, ref uint size, out uint count, IntPtr items);
}
