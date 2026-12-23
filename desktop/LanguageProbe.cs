using System;using System.IO;using System.Threading.Tasks;using Microsoft.Web.WebView2.Core;
internal sealed partial class PhaseWindow {
    async Task LanguageProbe(CoreWebView2 core){
        using(var stream=System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("PhaseShift.LanguageProbe.js"))
        using(var reader=new StreamReader(stream)){await core.ExecuteScriptAsync(reader.ReadToEnd());}
        await core.ExecuteScriptAsync("void window.__runLanguage("+(languageRead?"true":"false")+")");
        string result="null";for(int i=0;i<300&&result=="null";i++){await Task.Delay(90);result=await core.ExecuteScriptAsync("window.__languageReport||null");}
        if(!result.StartsWith("\"PASS|",StringComparison.Ordinal))throw new IOException("Locale regression: "+result);
        string expected=languageRead?"Phase Shift":"相位冲刺";
        for(int i=0;i<20&&Text!=expected;i++)await Task.Delay(60);
        if(Text!=expected)throw new IOException("Native title was not updated: "+Text);
        using(var outFile=File.Create(Path.Combine(qaDir,languageRead?"english-title.png":"chinese-pause.png")))await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,outFile);
        await Task.Delay(800);File.WriteAllText(Path.Combine(qaDir,languageRead?"language-read.txt":"language-write.txt"),"PASS\nNative title: "+Text+"\n"+result+"\nRuntime: "+environment.BrowserVersionString);
        finished=true;Environment.ExitCode=0;Close();
    }
}