#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Enters one phase, announces it, and ticks it once per frame until
        that tick says the phase is finished. close marks the terminal
        command as started. Freeze builds the frozen player list. Open
        producers are handed in on the phase event.

    Parameter(s):
        0: Phase name <STRING>

    Return Value:
        None

    Example:
        ["capture"] call uksf_lifecycle_fnc_phaseEnter
*/
params [["_phase", "", [""]]];

private _order = ["admitStop", "freeze", "capture", "drain", "shutdown", "close"];
if !(_phase in _order) exitWith {};

private _deadline = switch (_phase) do {
    case "admitStop": {2};
    case "freeze": {2};
    case "capture": {60};
    case "drain": {[0, 45] select (GVAR(goal) isEqualTo "shutdown")};
    case "shutdown": {130};
    case "close": {15};
    default {0};
};
private _hold = 0;

GVAR(phase) = _phase;
["phase", [["goal", GVAR(goal)], ["phase", _phase]]] call FUNC(report);
GVAR(phaseToken) = GVAR(phaseToken) + 1;
GVAR(reports) deleteAt _phase;
GVAR(phaseDeadlineAt) = diag_tickTime + _deadline;

if (_phase isEqualTo "freeze") then {
    GVAR(members) = [];
    {
        _y params ["_identity", "_admitted"];
        if (_admitted && {([_identity#0] call FUNC(connection)) isEqualTo _identity}) then {
            GVAR(members) pushBack [_x, _identity#0, _identity#1];
        };
    } forEach GVAR(admissions);
};
if (_phase isEqualTo "drain") then {
    _hold = [0, 30] select (GVAR(goal) isEqualTo "shutdown");
    [GVAR(goal) isEqualTo "shutdown", _hold] call FUNC(drainBegin);
};
if (_phase isEqualTo "close") then {
    GVAR(commandStarted) = true;
};

INFO_5("phase %1 %2 %3 %4 %5",_phase,GVAR(runId),GVAR(goal),_deadline,_hold);
[QGVAR(phase), [_phase, GVAR(runId), GVAR(goal), _deadline, _hold, +GVAR(members)]] call CBA_fnc_globalEvent;

[{
    params ["_args", "_idPFH"];
    if (_args call FUNC(phaseTick)) then {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };
}, 0, [_phase, GVAR(phaseToken)]] call CBA_fnc_addPerFrameHandler;
