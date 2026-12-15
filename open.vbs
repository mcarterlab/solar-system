' Launch the true-scale solar system viewer with its texture folder served
' over local HTTP (browsers refuse to load textures from a file:// page).
' Starts Python's static server hidden, then opens the page.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = here
sh.Run "python -m http.server 8791 --bind 127.0.0.1", 0, False
WScript.Sleep 900
sh.Run "http://127.0.0.1:8791/index.html", 1, False
