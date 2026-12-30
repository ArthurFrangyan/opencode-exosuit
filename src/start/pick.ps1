# The normal window of Windows for choosing a folder. Writes the folder, or nothing if the person closed it.
param([string]$Title = "Choose a folder")
$ErrorActionPreference = "Stop"
trap { exit 2 }
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class Folder {
  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class Dialog { }
  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IItem {
    void BindToHandler(IntPtr a, ref Guid b, ref Guid c, out IntPtr d);
    void GetParent(out IItem item);
    void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string name);
  }
  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDialog {
    [PreserveSig] int Show(IntPtr owner);
    void SetFileTypes(uint count, IntPtr types);
    void SetFileTypeIndex(uint index);
    void GetFileTypeIndex(out uint index);
    void Advise(IntPtr events, out uint cookie);
    void Unadvise(uint cookie);
    void SetOptions(uint options);
    void GetOptions(out uint options);
    void SetDefaultFolder(IItem item);
    void SetFolder(IItem item);
    void GetFolder(out IItem item);
    void GetCurrentSelection(out IItem item);
    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
    void GetResult(out IItem item);
  }
  public static string Choose(IntPtr owner, string title) {
    IDialog dialog = (IDialog)new Dialog();
    uint options;
    dialog.GetOptions(out options);
    dialog.SetOptions(options | 0x20 | 0x40); // folders only, and only ones with a path
    dialog.SetTitle(title);
    if (dialog.Show(owner) != 0) return "";
    IItem item;
    dialog.GetResult(out item);
    string name;
    item.GetDisplayName(0x80058000, out name);
    return name;
  }
}
"@
# It belongs to a window that nobody sees and that is always in front, so it can not open behind the terminal
$front = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = "CenterScreen"; Width = 1; Height = 1; FormBorderStyle = "None" }
$front.Show()
$front.Activate()
[Console]::Out.Write([Folder]::Choose($front.Handle, $Title))
$front.Close()
exit 0
