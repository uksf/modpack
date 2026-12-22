#include "script_component.hpp"

ADDON = false;

#include "XEH_PREP.hpp"

if (isServer) then {
    GVAR(sessionId) = EGVAR(lifecycle,runId);
    ["api"] call EFUNC(lifecycle,register);
};

[QEGVAR(lifecycle,message), {
    params ["_type", "_data"];
    if (!isServer) exitWith {};
    [_type, _data] call FUNC(sendEvent);
}] call CBA_fnc_addEventHandler;

[QEGVAR(lifecycle,phase), {
    params ["_phase", "", "_goal"];
    if (!isServer) exitWith {};
    if (_phase isNotEqualTo "close") exitWith {
        [QEGVAR(lifecycle,report), ["api", _phase, "done", ""]] call CBA_fnc_serverEvent;
    };
    if (_goal isNotEqualTo "shutdown") exitWith {
        [QEGVAR(lifecycle,report), ["api", "close", "done", ""]] call CBA_fnc_serverEvent;
    };
    private _seq = [] call FUNC(sendMissionEnded);
    [_seq, 10, {
        [QEGVAR(lifecycle,report), ["api", "close", "done", ""]] call CBA_fnc_serverEvent;
    }, [], EGVAR(lifecycle,phaseDeadlineAt)] call FUNC(whenSent);
}] call CBA_fnc_addEventHandler;

[QEGVAR(lifecycle,commandIssued), {
    params ["_goal"];
    if (!isServer || {_goal isNotEqualTo "restart"}) exitWith {};
    [] call FUNC(sendMissionEnded);
}] call CBA_fnc_addEventHandler;

if (isDedicated) then {
    call FUNC(initMission);
};

ADDON = true;
