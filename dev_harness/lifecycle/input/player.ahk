#NoEnv
#SingleInstance Force
#Persistent
SetBatchLines, -1
SendMode Input
SetTitleMatchMode, 2
pid := A_Args[1]
parent := A_Args[2]
stopFile := A_Args[3]
started := A_TickCount
held := {}
fired := {}
lastT := 0
OnExit, Release
WinActivate, ahk_pid %pid%
SetTimer, Drive, 20
return

Drive:
Process, Exist, %parent%
if (!ErrorLevel || FileExist(stopFile) || A_TickCount - started >= 360000)
    ExitApp
if !WinActive("ahk_pid " pid) {
    Gosub, ReleaseKeys
    return
}
t := Mod(A_TickCount - started, 30000)
if (t < lastT)
    fired := {}
lastT := t
keys := ""
if (t < 12000 || (t >= 14000 && t < 20000) || (t >= 25000 && t < 29000))
    keys .= "w"
if (t < 8000 || (t >= 15000 && t < 20000))
    keys .= "q"
if (t >= 12000 && t < 14000)
    keys .= "a"
if (t >= 20000 && t < 22000)
    keys .= "d"
if (t >= 22000 && t < 24000)
    keys .= "s"
if ((t >= 25000 && t < 25300) || (t >= 28000 && t < 28300))
    keys .= "h"
if (t >= 25000 && t < 27000)
    keys .= "a"
if (t >= 27000 && t < 29000)
    keys .= "d"
for key, scan in {w:"011", a:"01E", s:"01F", d:"020", q:"02A", h:"01D"} {
    want := InStr(keys, key)
    if (want && !held[key]) {
        SendInput, {sc%scan% down}
        held[key] := 1
    } else if (!want && held[key]) {
        SendInput, {sc%scan% up}
        held.Delete(key)
    }
}
for i, action in [{at:8000, scan:"02D"}, {at:10000, scan:"02C"}, {at:14000, scan:"02C"}, {at:25100, scan:"02E"}, {at:28100, scan:"02E"}] {
    if (t >= action.at && !fired[i]) {
        SendInput, % "{sc" action.scan "}"
        fired[i] := 1
    }
}
if ((t >= 2000 && t < 2200) || (t >= 16000 && t < 16200))
    DllCall("mouse_event", "UInt", 1, "Int", 600, "Int", 0, "UInt", 0, "UPtr", 0)
else if ((t >= 5000 && t < 5200) || (t >= 18000 && t < 18200))
    DllCall("mouse_event", "UInt", 1, "Int", -1000, "Int", 0, "UInt", 0, "UPtr", 0)
else if (t >= 25000 && t < 29000)
    DllCall("mouse_event", "UInt", 1, "Int", 3, "Int", 0, "UInt", 0, "UPtr", 0)
return

ReleaseKeys:
for key, scan in {w:"011", a:"01E", s:"01F", d:"020", q:"02A", h:"01D"} {
    if (held[key])
        SendInput, {sc%scan% up}
}
held := {}
return

Release:
Gosub, ReleaseKeys
ExitApp
