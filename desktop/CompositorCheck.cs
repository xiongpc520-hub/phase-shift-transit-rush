using System;using System.IO;using System.Drawing;using System.Collections.Generic;using System.Threading.Tasks;using Microsoft.Web.WebView2.Core;
internal sealed partial class PhaseWindow {
    async Task CompositorCheck(CoreWebView2 core){
        string lang=await core.ExecuteScriptAsync("document.documentElement.lang");
        if(lang.Trim((char)34)!=(compositorMode=="msaa"?"zh-CN":"en"))throw new IOException("Wrong live compositor test language: "+lang);
        string modeOK=await core.ExecuteScriptAsync("(()=>{const s=JSON.parse(localStorage.getItem('phase-shift:v6:settings:1'));return s.antiAlias==="+(compositorMode=="msaa"?"'msaa'":"'fxaa'")+"&&s.postFx==="+(compositorMode=="msaa"?"false":"true")+(compositorMode=="legacy"?"&&s.volume===.35":"")+"})()");
        if(modeOK!="true")throw new IOException("The stored profile did not apply requested quality/migration: "+compositorMode);
        await core.ExecuteScriptAsync("document.querySelector('[data-action=start]').click()");
        await Task.Delay(450);await core.ExecuteScriptAsync("__captureStats.armPacing()");
        var values=new List<string>();int bad=0;int notRunning=0;
        values.Add("i,timeMs,grayFraction,unique,lumaRange,averageR,averageG,averageB,events");
        var watch=System.Diagnostics.Stopwatch.StartNew();
        int total=0;for(int i=0;i<110 || watch.ElapsedMilliseconds<30000;i++){ total=i+1;
            if(i==8)await core.ExecuteScriptAsync("document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',bubbles:true}));");
            if(i==15)await core.ExecuteScriptAsync("document.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW',bubbles:true}));document.dispatchEvent(new MouseEvent('mousemove',{movementX:20,movementY:-5,bubbles:true}));");
            if(i==23||i==29||(i>45&&i%15==0))await core.ExecuteScriptAsync("document.dispatchEvent(new MouseEvent('mousedown',{button:2,bubbles:true}));document.dispatchEvent(new MouseEvent('mouseup',{button:2,bubbles:true}));");
            if(i==35||(i>45&&i%22==0))await core.ExecuteScriptAsync("document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyQ',bubbles:true}));document.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyQ',bubbles:true}));");
            using(var m=new MemoryStream()){
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,m);m.Position=0;
                using(var img=new Bitmap(m)){
                    int gray=0,n=0;double sr=0,sg=0,sb=0;int min=255,max=0;var distinct=new HashSet<int>();
                    for(int y=img.Height/5;y<img.Height*3/4;y+=11)for(int x=img.Width/4;x<img.Width*3/4;x+=9){
                        Color c=img.GetPixel(x,y);n++;int hi=Math.Max(c.R,Math.Max(c.G,c.B)),lo=Math.Min(c.R,Math.Min(c.G,c.B));if(hi-lo<7)gray++;
                        int l=(c.R*2+c.G*5+c.B)/8;min=Math.Min(min,l);max=Math.Max(max,l);distinct.Add((c.R/12)*1024+(c.G/12)*32+c.B/12);sr+=c.R;sg+=c.G;sb+=c.B;
                    }
                    string js=await core.ExecuteScriptAsync("JSON.stringify({f:__captureStats.frames,l:__captureStats.webglLost,visible:document.visibilityState,run:document.querySelector('.ps-overlay').hidden,dpr:devicePixelRatio,aa:document.querySelector('canvas.phase-world-canvas')?.dataset.aa})");
                    if(!js.Contains("\"run\":true")&&!js.Contains("\\\"run\\\":true"))notRunning++;
                    values.Add(String.Join(",",new string[]{i.ToString(),watch.ElapsedMilliseconds.ToString(),(gray/(double)n).ToString("F3",System.Globalization.CultureInfo.InvariantCulture),distinct.Count.ToString(),(max-min).ToString(),(sr/n).ToString("F1"),(sg/n).ToString("F1"),(sb/n).ToString("F1"),js}));
                    if(distinct.Count<8)bad++; if(i==0||i==25||i==89||(distinct.Count<8&&bad<=2))img.Save(Path.Combine(qaDir,"frame-"+i+".png"),System.Drawing.Imaging.ImageFormat.Png);
                }
            }
            await Task.Delay(11+(i*17)%47);
        }
        File.WriteAllText(Path.Combine(qaDir,"pacing.json"),await core.ExecuteScriptAsync("__captureStats.pacing()"));File.WriteAllLines(Path.Combine(qaDir,"frames.csv"),values);File.WriteAllText(Path.Combine(qaDir,"done.txt"),(bad==0&&notRunning==0?"PASS":"FAIL")+" | "+compositorMode+" | "+total+" natural-RAF composited samples in "+watch.ElapsedMilliseconds+" ms; flat frames: "+bad+"; not running: "+notRunning+" | locale "+lang.Trim((char)34)+" | WebView2 "+environment.BrowserVersionString);
        finished=true;Environment.ExitCode=bad==0&&notRunning==0?0:1;Close();
    }
}
