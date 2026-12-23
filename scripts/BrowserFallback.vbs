Option Explicit
Dim sh, fs, loc, scriptPath, node, cmd, rc
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
loc=fs.GetParentFolderName(WScript.ScriptFullName)
scriptPath=fs.BuildPath(loc,"launch.mjs")
node=sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
If Not fs.FileExists(node) Then
 MsgBox "The browser fallback needs Node.js. Use the Phase Shift desktop shortcut instead.",48,"Phase Shift V6"
 WScript.Quit 1
End If
cmd=Chr(34) & node & Chr(34) & " " & Chr(34) & scriptPath & Chr(34)
rc=sh.Run(cmd,0,True)
If rc<>0 Then MsgBox "Could not start the V6 browser game on 127.0.0.1:52386. Check that the V6 directory is complete and the port is not in use.",48,"Phase Shift V6"
