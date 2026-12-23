/*
    Author:
        UKSF
    Description:
        Read this machine's load and telemetry state. The first call starts a frame rate reading every second, and each call reports the readings since the call before.
    Parameter(s):
        None
    Return Value:
        Telemetry producer, 0 while capture is closed; living local AI; land vehicles in the mission; average frame rate; minimum frame rate; shots recorded here; rows dropped by the extension <ARRAY>
    Example:
        call compile preprocessFileLineNumbers "actions\sample.sqf"
*/
if (isNil "c1_fps") then {
    c1_fps = [diag_fps];
    [{c1_fps pushBack diag_fps}, 1] call CBA_fnc_addPerFrameHandler;
};
private _readings = c1_fps;
c1_fps = [];
if (_readings isEqualTo []) then {_readings = [diag_fps]};
private _total = 0;
{_total = _total + _x} forEach _readings;
private _open = missionNamespace getVariable ["uksf_telemetry_captureActive", false];
[
    [0, missionNamespace getVariable ["uksf_telemetry_producerId", 0]] select _open,
    {alive _x && {local _x} && {!isPlayer _x}} count allUnits,
    {_x isKindOf "LandVehicle"} count vehicles,
    round (10 * _total / count _readings) / 10,
    round (10 * selectMin _readings) / 10,
    missionNamespace getVariable ["uksf_telemetry_shotSeq", 0],
    parseNumber (missionNamespace getVariable ["uksf_telemetry_droppedSeen", "0"])
]
