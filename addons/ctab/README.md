# cTab

Adds an app launcher to the cTab Android dialog. The back key on the phone opens the launcher. The Home key returns to cTab's BFT page.

The launcher needs the `ctab_core.pbo` patch in `patches/@uksf_dependencies/ctab_core.pbo.json`. The patch makes `cTab_fnc_updateInterface` show no cTab page in `UKSF_` modes and raise `uksf_ctab_modeChanged` after every page change. It also hides cTab's marker submenus in `UKSF_` modes, keeps the map position and zoom of an app map for the return to BFT, and stops F6, F7, and Delete acting on cTab's hidden BFT map while an app is open.

The addon registers these apps:

- Route: click the map to add waypoints. Legs are straight or follow roads through `calculatePath`, requested in parts for long legs. Shows the length and the travel time on foot and by vehicle.
- Elevation: click the map to place an observer. Shows terrain visibility or relative height over a 50 by 50 grid, drawn only while the app is open. Buildings and other objects are ignored.
- Reports: TIC, TIC CLEAR, EAGLE DOWN, BDA, SALUTE, and FRAGO forms, sent through cTab messaging to chosen recipients. Grid fields are attached as map positions, which cTab shows to everyone on the sender's encryption key. A grid that is not on the map stops the send.
- Messages: a scrolling history of the newest 40 messages, and a composer. Recipient lists in Messages and Reports update while the app is open.
- HAHO / HALO: click the map to set the drop zone. Calculates the release point from the wind, using 67 m/s freefall, 3 m/s canopy sink, and 4.4 m/s canopy glide measured in Arma. HALO opens 500 m above the drop zone. HAHO opens 300 m below the exit. An exit too low for the drop zone is raised, and the panel says so.
- Weather: time, sunrise and sunset, moon, cloud, fog, rain, wind, temperature, pressure, and humidity from ACE Weather.
- Friendly: groups that cTab shows on BFT, with grid, range, bearing, and each member's transport and state.
- Drones: friendly UAVs in cTab's UAV list. Observe a map point, escort the requester, hold, or return. The task runs where the drone's crew group is local. A drone with no AI crew cannot take a task. The list updates while the app is open.
- MPU-5: sets the active talk group, the monitored talk groups, and the power of a carried MPU-5, the TX slots and monitor audio, and the gateway and bridge, and shows its direct links and reachable mesh nodes. Opening the MPU-5 from ACRE opens this app. The app registers only when the UKSF ACRE fork provides `acre_sys_mpu5`. The Feeds page shows only when the TOC screen functions `Iceman_fnc_toc_*` are loaded.

The `patches/acre_mpu5` config makes the MPU-5 a cTab Android device. It is skipped when `acre_sys_mpu5` is missing.

Route, Elevation, HAHO / HALO, and Drones show a side panel over the BFT map. The other apps fill the screen. The dialog reopens on the last app.

To add an app, register it on every client:

```sqf
["route", "Route", {
    params ["_display", "_group"];
}, {
    params ["_display", "_group"];
}, false] call uksf_ctab_fnc_registerApp;
```

The open code builds the app's controls inside `_group`, which fills the phone screen. Pass `true` as the last argument to get a side panel over the map instead; the open code then also gets the map control as its third parameter. The close code runs before the launcher deletes `_group`.
