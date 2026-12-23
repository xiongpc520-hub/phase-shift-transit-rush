using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Principal;

internal static class ProfileFolders {
    const string Marker=".phase-shift-v6-profile";
    internal static IEnumerable<string> Production(string install) {
        string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
               home=Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
               roaming=Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        var folders=new List<string>();
        if(!String.IsNullOrWhiteSpace(local))folders.Add(Path.Combine(local,"PhaseShiftGame","V6","WebView"));
        if(!String.IsNullOrWhiteSpace(home))folders.Add(Path.Combine(home,"Saved Games","PhaseShift","V6","WebView"));
        if(!String.IsNullOrWhiteSpace(local))folders.Add(Path.Combine(local,"PhaseShiftV6Player","WebView"));
        if(!String.IsNullOrWhiteSpace(roaming))folders.Add(Path.Combine(roaming,"PhaseShiftGame","V6","WebView"));
        // Never use TEMP for the player's records. A per-user portable sibling is last resort,
        // outside the deliverable directory so replacing the game folder preserves its data.
        string sid=WindowsIdentity.GetCurrent().User.Value;
        folders.Add(Path.GetFullPath(Path.Combine(install,"..","PhaseShiftV6PlayerData",sid,"WebView")));
        return folders;
    }
    internal static List<string> InOrder(IEnumerable<string> folders) {
        return folders.Select(Path.GetFullPath).Distinct(StringComparer.OrdinalIgnoreCase).OrderByDescending(Marked).ToList();
    }
    static bool Marked(string path) { try{return File.Exists(Path.Combine(path,Marker));}catch{return false;} }
    internal static void Mark(string path) {
        if(Marked(path))return;
        try{using(var file=new FileStream(Path.Combine(path,Marker),FileMode.CreateNew,FileAccess.Write,FileShare.Read)){file.WriteByte(6);}}catch(IOException){}catch(UnauthorizedAccessException){}
    }
    internal static void VerifyWritable(string path) {
        Directory.CreateDirectory(path);
        // The unique temporary probe belongs to this invocation only. Never open/change player files.
        string probe=Path.Combine(path,".phase-write-"+Guid.NewGuid().ToString("N"));
        using(var f=new FileStream(probe,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,128,FileOptions.DeleteOnClose)){
            f.WriteByte(1);f.Flush();
        }
    }
    internal static bool PathFailure(Exception e) {
        uint h=unchecked((uint)e.HResult);
        return e is UnauthorizedAccessException || e is IOException || e is System.Security.SecurityException ||
            h==0x80070005 || h==0x80070020 || h==0x80070021 || h==0x80070003 || h==0x800700b7;
    }
}
