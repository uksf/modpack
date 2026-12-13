using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

static class ServerWrap
{
    const int JobObjectExtendedLimitInformation = 9;
    const uint KillOnJobClose = 0x2000;

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);

    [DllImport("kernel32.dll")]
    static extern bool SetInformationJobObject(IntPtr job, int kind, IntPtr info, uint length);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

    [StructLayout(LayoutKind.Sequential)]
    struct Basic
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct Io
    {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct Extended
    {
        public Basic Basic;
        public Io Io;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    static int Main()
    {
        var dir = Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName);
        var cfg = File.ReadAllLines(Path.Combine(dir, "server-wrap.cfg"));
        var proxy = cfg[0];
        var real = cfg[1];
        if (string.IsNullOrEmpty(proxy) || string.IsNullOrEmpty(real)) return 2;
        var command = Environment.CommandLine;
        var exe = Process.GetCurrentProcess().MainModule.FileName;
        string args;
        if (command.StartsWith("\""))
        {
            args = command.Substring(command.IndexOf('"', 1) + 1).TrimStart();
        }
        else
        {
            args = command.Substring(exe.Length).TrimStart();
        }
        args = Regex.Replace(args, "-apiUrl=\"[^\"]*\"", "-apiUrl=\"" + proxy + "\"", RegexOptions.IgnoreCase);
        args = Regex.Replace(args, "-apiUrl=\\S+", "-apiUrl=\"" + proxy + "\"", RegexOptions.IgnoreCase);
        var job = CreateJobObject(IntPtr.Zero, null);
        var info = new Extended();
        info.Basic.LimitFlags = KillOnJobClose;
        var size = Marshal.SizeOf(typeof(Extended));
        var ptr = Marshal.AllocHGlobal(size);
        Marshal.StructureToPtr(info, ptr, false);
        SetInformationJobObject(job, JobObjectExtendedLimitInformation, ptr, (uint)size);
        var child = Process.Start(new ProcessStartInfo(real, args) { UseShellExecute = false });
        AssignProcessToJobObject(job, child.Handle);
        child.WaitForExit();
        return child.ExitCode;
    }
}
