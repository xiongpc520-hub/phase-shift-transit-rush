using System;
using System.IO;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class PhaseWindow : Form {
    WebView2 view=new WebView2();
    readonly List<string> attempts=new List<string>();
    string chosen="";
    readonly string root=AppDomain.CurrentDomain.BaseDirectory, origin="https://phase-shift-v6.invalid/";
    readonly bool qa, read, profileCheck, compositorCheck, languageCheck, languageRead;
    bool zh;int localeRequest;
    readonly string qaDir;readonly string compositorMode;
    FormBorderStyle oldBorder; FormWindowState oldState; bool full;
    bool finished;
    CoreWebView2Environment environment;
    // Keep hidden QA from activating the player's foreground window.
    protected override bool ShowWithoutActivation {get{return qa;}}
    protected override CreateParams CreateParams {get{var cp=base.CreateParams;if(qa)cp.ExStyle|=0x08000000;return cp;}}
    internal PhaseWindow(string[] args) {
        languageRead=Array.IndexOf(args,"--phase-language-read")>=0;languageCheck=languageRead||Array.IndexOf(args,"--phase-language")>=0;
        read=Array.IndexOf(args,"--phase-smoke-read")>=0;
        profileCheck=Array.IndexOf(args,"--phase-profile-check")>=0;
        compositorMode=Array.IndexOf(args,"--phase-msaa")>=0?"msaa":Array.IndexOf(args,"--phase-legacy")>=0?"legacy":"default";compositorCheck=Array.IndexOf(args,"--phase-compositor-smoke")>=0;qa=languageCheck||compositorCheck||profileCheck||read||Array.IndexOf(args,"--phase-smoke")>=0;
        qaDir=Path.GetFullPath(Path.Combine(root,"..","..",".desktop-qa",languageCheck?"v6.3-language":compositorCheck?"v6.3-compositor-"+compositorMode:"v6.3-settings"));
        AutoScaleDimensions=new SizeF(96F,96F); AutoScaleMode=AutoScaleMode.Dpi;Text="Phase Shift";BackColor=Color.FromArgb(10,19,32);
        StartPosition=FormStartPosition.CenterScreen;ClientSize=new Size(1280,760);MinimumSize=new Size(800,540);KeyPreview=true;
        string icon=Path.Combine(root,"phase-shift.ico");if(File.Exists(icon))Icon=new Icon(icon);
        if(qa){ShowInTaskbar=false;Opacity=0;if(compositorCheck)ClientSize=new Size(1280,758);else if(!profileCheck)ClientSize=read?new Size(1920,1140):new Size(1280,720);}
        view.Dock=DockStyle.Fill;view.DefaultBackgroundColor=BackColor;Controls.Add(view);
        Shown+=async delegate{try{await Boot();}catch(Exception ex){Fail(ex.Message);}};
        FormClosed+=delegate{view.Dispose();};
    }
    protected override bool ProcessCmdKey(ref Message msg,Keys keys) {
        if(keys==Keys.F11){ToggleScreen();return true;}return base.ProcessCmdKey(ref msg,keys);
    }
    void ToggleScreen(){ if(full){FormBorderStyle=oldBorder;WindowState=oldState;}else{oldState=WindowState;oldBorder=FormBorderStyle;FormBorderStyle=FormBorderStyle.None;WindowState=FormWindowState.Maximized;}full=!full; }
    bool Allowed(string value) {
        Uri u; return Uri.TryCreate(value,UriKind.Absolute,out u)&&u.Scheme=="https"&&u.Host=="phase-shift-v6.invalid"&&u.IsDefaultPort;
    }
    string Local(string en,string cn){return zh?cn:en;}
    async Task SyncLanguage(CoreWebView2 core){
        // Never accept arbitrary title text or enable web messages. Only read the local app's locale.
        int request=++localeRequest;
        if(IsDisposed||!Allowed(core.Source))return;
        try{var v=await core.ExecuteScriptAsync("document.documentElement.lang");if(IsDisposed||request!=localeRequest||!Allowed(core.Source))return;
            zh=v!=null && v.Trim((char)34)=="zh-CN";Text=Local("Phase Shift","相位冲刺");
        }catch(InvalidOperationException){}catch(System.Runtime.InteropServices.COMException){}
    }
    void Fail(string message){
        if(finished)return;finished=true;
        if(qa){try {Directory.CreateDirectory(qaDir);File.WriteAllText(Path.Combine(qaDir,languageCheck?(languageRead?"language-read.txt":"language-write.txt"):profileCheck?"production.txt":read?"read.txt":"write.txt"),"FAIL\n"+message);}catch(Exception){/* A QA log error must not open a Windows dialog or recurse through Fail(). */}}
        else MessageBox.Show(this,Local("The game could not start:\n\n","启动未完成：\n\n")+message,Local("Phase Shift","相位冲刺"),MessageBoxButtons.OK,MessageBoxIcon.Warning);
        Environment.ExitCode=1;Close();
    }
    async Task Boot(){
        string dist=Path.Combine(root,"game");
        if(!File.Exists(Path.Combine(dist,"index.html")))throw new IOException(Local("Cannot find game/index.html. Extract and keep the entire game folder together.","找不到 game/index.html。请保留完整游戏目录。"));
        IEnumerable<string> folders;
        if(!qa||profileCheck)folders=ProfileFolders.Production(root);
        else if(languageCheck){
            Guid token;if(!Guid.TryParseExact(Environment.GetEnvironmentVariable("PHASE_LANGUAGE_TEST_ID"),"N",out token))throw new IOException("Missing isolated language QA token.");
            Directory.CreateDirectory(qaDir);folders=new[]{Path.Combine(qaDir,"sessions",token.ToString("N"),"WebView")};
        }
        else {
            Directory.CreateDirectory(qaDir);string block=Path.Combine(qaDir,"not-a-folder");
            if(!File.Exists(block))using(var sentinel=new FileStream(block,FileMode.CreateNew))sentinel.WriteByte(1);
            folders=new[]{read?Path.Combine(qaDir,"new-priority"):Path.Combine(block,"WebView"),Path.Combine(qaDir,"durable-fallback","WebView")};
        }
        foreach(string dir in ProfileFolders.InOrder(folders)){
            try{
                ProfileFolders.VerifyWritable(dir);
                environment=await CoreWebView2Environment.CreateAsync(null,dir,null);
                if(profileCheck){var opts=environment.CreateCoreWebView2ControllerOptions();opts.ProfileName="LaunchCheck";opts.IsInPrivateModeEnabled=true;await view.EnsureCoreWebView2Async(environment,opts);}
                else await view.EnsureCoreWebView2Async(environment);
                chosen=dir;break;
            }catch(WebView2RuntimeNotFoundException){throw new InvalidOperationException(Local("Microsoft Edge WebView2 Runtime was not found. Install the official Microsoft Evergreen Runtime and try again.","未检测到微软 WebView2 Runtime。请安装官方 Evergreen Runtime 后再试。"));}
            catch(Exception ex){
                if(!ProfileFolders.PathFailure(ex))throw;
                attempts.Add(dir+" ("+ex.Message+")");
                Controls.Remove(view);view.Dispose();view=new WebView2();view.Dock=DockStyle.Fill;view.DefaultBackgroundColor=BackColor;Controls.Add(view);
            }
        }
        if(chosen=="")throw new IOException(Local("No writable save location was found. Extract the entire game to a folder you can write to. Do not run as administrator or change Windows security settings.\n","没有可写的游戏存档位置；不需要管理员权限，也请勿修改 Windows 安全设置。请将完整游戏解压到你可写的目录再试。\n")+String.Join("\n",attempts));
        CoreWebView2 core=view.CoreWebView2;
        core.Settings.AreDevToolsEnabled=false;core.Settings.AreDefaultContextMenusEnabled=false;core.Settings.IsStatusBarEnabled=false;core.Settings.IsZoomControlEnabled=false;core.Settings.IsWebMessageEnabled=false;core.Settings.AreHostObjectsAllowed=false;
        view.ZoomFactor=1;core.DocumentTitleChanged+=async delegate{await SyncLanguage(core);};core.ContainsFullScreenElementChanged+=delegate{if(core.ContainsFullScreenElement!=full)ToggleScreen();};
        core.SetVirtualHostNameToFolderMapping("phase-shift-v6.invalid",dist,CoreWebView2HostResourceAccessKind.DenyCors);
        core.NavigationStarting+=delegate(object sender,CoreWebView2NavigationStartingEventArgs e){if(!Allowed(e.Uri))e.Cancel=true;};
        core.NewWindowRequested+=delegate(object sender,CoreWebView2NewWindowRequestedEventArgs e){e.Handled=true;};
        core.PermissionRequested+=delegate(object sender,CoreWebView2PermissionRequestedEventArgs e){e.State=CoreWebView2PermissionState.Deny;};
        core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
        core.WebResourceRequested+=delegate(object sender,CoreWebView2WebResourceRequestedEventArgs e){
            string url=e.Request.Uri;
            if(!Allowed(url)&&!url.StartsWith("data:",StringComparison.Ordinal)&&!url.StartsWith("blob:https://phase-shift-v6.invalid/",StringComparison.Ordinal))
                e.Response=environment.CreateWebResourceResponse(null,403,"Offline","Cache-Control: no-store");
        };
        core.ProcessFailed+=delegate(object sender,CoreWebView2ProcessFailedEventArgs e){if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited||e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited)Fail(Local("The built-in display process exited: ","内置画面进程已退出：")+e.ProcessFailedKind);};
        core.NavigationCompleted+=async delegate(object sender,CoreWebView2NavigationCompletedEventArgs e){
            try{if(!e.IsSuccess)throw new IOException(Local("The game page could not load: ","页面未加载：")+e.WebErrorStatus);
                bool ready=false;
                for(int i=0;i<70&&!ready;i++){
                    ready=await core.ExecuteScriptAsync("Boolean(document.querySelector('button[data-action=start]')&&document.querySelector('canvas')?.getContext('webgl2'))")=="true";
                    if(!ready)await Task.Delay(180);
                }
                if(!ready)throw new IOException(Local("The game could not start its WebGL 2 renderer.","未能建立 WebGL 2 画面。"));await SyncLanguage(core);
                if(!profileCheck)ProfileFolders.Mark(chosen);
                if(languageCheck)await LanguageProbe(core);else if(compositorCheck)await CompositorCheck(core);else if(qa)await Probe(core);
            }catch(Exception ex){Fail(ex.Message);}
        };
        if(languageCheck){
            // Seed old V6.2-compatible quality/settings and a record, but no language, only in a fresh isolated QA profile.
            if(!languageRead)await core.AddScriptToExecuteOnDocumentCreatedAsync("localStorage.setItem('phase-shift:v6:settings:1',JSON.stringify({quality:'high',volume:.37,sensitivity:1.45,muted:true}));localStorage.setItem('phase-shift:phase-shift/relay-01:standard:rules-v5:pb',JSON.stringify({v:1,time:67.25,frames:null,splits:[{sector:1,time:67.25}]}));");
            using(var stream=System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("PhaseShift.SimInput.js"))
            using(var reader=new StreamReader(stream)){await core.AddScriptToExecuteOnDocumentCreatedAsync(reader.ReadToEnd());}
            await core.AddScriptToExecuteOnDocumentCreatedAsync("(()=>{const t=window.__qaSigns=[];const o=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(s,x,y,...a){if(this.canvas.width>=500&&t.length<8192)t.push([this.canvas.width,y,String(s)]);return o.call(this,s,x,y,...a)}})()");
        }
        if(compositorCheck){
        using(var stream=System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("PhaseShift.SimInput.js"))
        using(var rd=new StreamReader(stream)){string init=compositorMode=="msaa"?"{quality:'custom',antiAlias:'msaa',postFx:false,renderScale:1,drawDistance:480,shadows:'high'}":compositorMode=="legacy"?"{quality:'high',antiAlias:'msaa',postFx:true,renderScale:1,drawDistance:480,shadows:'high',volume:.35}":"{}";string locale=compositorMode=="msaa"?"zh-CN":"en";await core.AddScriptToExecuteOnDocumentCreatedAsync(rd.ReadToEnd()+";localStorage.setItem('phase-shift:v6:language:1','"+locale+"');localStorage.setItem('phase-shift:v6:settings:1',JSON.stringify("+init+"));");}
        }
        core.Navigate(origin+"index.html");
    }
    async Task Probe(CoreWebView2 core){
        if(profileCheck){
            int mapCount;string actual=await core.ExecuteScriptAsync("String(document.querySelectorAll('button[data-map]').length)");
            if(!Int32.TryParse(actual.Trim('\"'),out mapCount)||mapCount<4)throw new IOException("四条路线未就绪");
            Directory.CreateDirectory(qaDir);
            File.WriteAllText(Path.Combine(qaDir,"production.txt"),"PASS\nActual profile root: "+chosen+"\nInPrivate QA controller; player data not used.\nWebGL 2, routes: "+mapCount+"\nRuntime: "+environment.BrowserVersionString+"\nSkipped: "+String.Join(" | ",attempts));
            finished=true;Environment.ExitCode=0;Close();return;
        }
        string check;
        using(var resource=System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("PhaseShift.SettingsProbe.js"))
        using(var reader=new StreamReader(resource)){check=reader.ReadToEnd();}
        string result=await core.ExecuteScriptAsync("window.__phaseRead="+(read?"true":"false")+";"+check);
        if(result==null||!result.Contains("PASS|"))throw new IOException("设置/原生像素验证失败："+result);
        string route=await core.ExecuteScriptAsync("location.href");
        await core.ExecuteScriptAsync("document.querySelector('button[data-action=options]').click()");await Task.Delay(180);
        using(var stream=File.Create(Path.Combine(qaDir,read?"settings-graphics-1140.png":"settings-graphics-720.png")))await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
        await core.ExecuteScriptAsync("document.querySelector('button[data-action=opt-back]').click()");await Task.Delay(120);
        using(var stream=File.Create(Path.Combine(qaDir,read?"menu-1140.png":"menu-720.png")))await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
        // Let Chromium commit the isolated user data before exiting normally.
        await Task.Delay(1100);
        File.WriteAllText(Path.Combine(qaDir,languageCheck?(languageRead?"language-read.txt":"language-write.txt"):profileCheck?"production.txt":read?"read.txt":"write.txt"),"PASS\n"+result+"\nOrigin: "+route+"\nRuntime: "+environment.BrowserVersionString+"\nSelected profile: "+chosen+"\nSkipped: "+String.Join(" | ",attempts));
        finished=true;Environment.ExitCode=0;Close();
    }
}
internal static class PhaseShiftEntry{
    [STAThread]static int Main(string[] args){
        bool testing=Array.IndexOf(args,"--phase-language")>=0||Array.IndexOf(args,"--phase-language-read")>=0||Array.IndexOf(args,"--phase-compositor-smoke")>=0||Array.IndexOf(args,"--phase-smoke")>=0||Array.IndexOf(args,"--phase-smoke-read")>=0||Array.IndexOf(args,"--phase-profile-check")>=0;
        if(testing){Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);Application.ThreadException+=delegate{Environment.Exit(1);};}
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        try{using(var form=new PhaseWindow(args))Application.Run(form);return Environment.ExitCode;}
        catch(Exception e){if(!testing)MessageBox.Show("The game could not start: "+e.Message,"Phase Shift");return 1;}
    }
}
