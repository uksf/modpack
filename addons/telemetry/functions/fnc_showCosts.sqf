#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Show per-producer capture timings and mission-wide switches in Zeus. A producer leaves the picker 10 seconds after its last report. Closing the display stops requests.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_showCosts
*/
disableSerialization;
private _parent = findDisplay 312;
if (isNull _parent) exitWith {};
private _display = _parent createDisplay "RscDisplayEmpty";
private _make = {
    params ["_class", "_left", "_top", "_width", "_height", "_text"];
    private _ctrl = _display ctrlCreate [_class, -1];
    _ctrl ctrlSetPosition [_left, _top, _width, _height];
    _ctrl ctrlCommit 0;
    _ctrl ctrlSetText _text;
    _ctrl
};
private _bg = ["RscText", 0.02, 0.04, 0.96, 0.92, ""] call _make;
_bg ctrlSetBackgroundColor [0, 0, 0, 0.92];
["RscText", 0.05, 0.06, 0.82, 0.05, "Telemetry capture   |   Mean µs per frame"] call _make;
private _close = ["RscButton", 0.88, 0.06, 0.07, 0.05, "X"] call _make;
_close ctrlAddEventHandler ["ButtonClick", {(ctrlParent (_this select 0)) closeDisplay 1}];
private _picker = ["RscCombo", 0.05, 0.13, 0.9, 0.05, ""] call _make;
private _total = ["RscText", 0.05, 0.19, 0.9, 0.05, "Waiting for producer samples..."] call _make;
private _labels = ["Map markers", "Building changes", "Weather", "Frame rate", "Vehicle status", "Turret direction", "Projectile paths", "Remote control", "Medical state", "Explosive events", "Crates and objects", "Doors and gates", "Refuelling", "Loadouts"];
private _rows = [];
{
    private _yPos = 0.25 + 0.040 * _forEachIndex;
    private _label = ["RscText", 0.05, _yPos, 0.43, 0.038, _labels select _forEachIndex] call _make;
    private _value = ["RscText", 0.49, _yPos, 0.16, 0.038, "-"] call _make;
    private _button = ["RscButton", 0.66, _yPos, 0.29, 0.038, ""] call _make;
    _button setVariable ["area", _x];
    _button ctrlAddEventHandler ["ButtonClick", {
        private _area = (_this select 0) getVariable "area";
        [_area, _area in GVAR(disabledAreas)] remoteExecCall [QFUNC(setArea), 2];
    }];
    _rows pushBack [_value, _button];
} forEach GVAR(areas);
["RscText", 0.05, 0.85, 0.91, 0.05, "Switches affect all producers. Core capture stays on."] call _make;
["RscText", 0.05, 0.9, 0.91, 0.05, "Frame time includes sampling. Event costs are separate."] call _make;
GVAR(reports) = createHashMap;
private _handler = [QGVAR(costReport), {
    params ["_id", "_role", "_frames", "_values"];
    GVAR(reports) set [format ["%1  #%2", _role, _id], [diag_tickTime, _frames, _values]];
}] call CBA_fnc_addEventHandler;
[{
    disableSerialization;
    params ["_args", "_id"];
    _args params ["_display", "_picker", "_total", "_rows", "_handler", "_next", "_shown"];
    if (isNull _display || {!GVAR(captureActive)}) exitWith {
        [QGVAR(costReport), _handler] call CBA_fnc_removeEventHandler;
        [_id] call CBA_fnc_removePerFrameHandler;
        if (!isNull _display) then {_display closeDisplay 1};
    };
    if (diag_tickTime >= _next) then {
        [] remoteExecCall [QFUNC(requestCosts), 2];
        _args set [5, diag_tickTime + 5];
    };
    {
        if (diag_tickTime - (_y select 0) >= 10) then {GVAR(reports) deleteAt _x};
    } forEach +GVAR(reports);
    private _names = keys GVAR(reports);
    _names sort true;
    if (_names isNotEqualTo _shown) then {
        _args set [6, _names];
        private _selected = _picker lbText (lbCurSel _picker);
        lbClear _picker;
        {_picker lbAdd _x} forEach _names;
        _picker lbSetCurSel ((_names find _selected) max 0);
    };
    private _key = _picker lbText (lbCurSel _picker);
    (GVAR(reports) getOrDefault [_key, [-100, 0, []]]) params ["_at", "_frames", "_values"];
    private _fresh = diag_tickTime - _at < 10;
    if (_fresh) then {
        _total ctrlSetText format ["Capture frame handler: %1 µs  (%2 frames)", _values select 0, _frames];
    } else {_total ctrlSetText "Waiting for producer samples..."};
    {
        _x params ["_value", "_button"];
        private _off = (GVAR(areas) select _forEachIndex) in GVAR(disabledAreas);
        _button ctrlSetText (["Turn off", "Turn on"] select _off);
        _value ctrlSetText (if (_off) then {"Off"} else {if (_fresh) then {str (_values select (_forEachIndex + 1))} else {"-"}});
    } forEach _rows;
}, 0.25, [_display, _picker, _total, _rows, _handler, 0, []]] call CBA_fnc_addPerFrameHandler;
