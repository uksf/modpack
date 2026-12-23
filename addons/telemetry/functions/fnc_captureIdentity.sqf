#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 14 when this producer first tracks an object or its identity changes. A cheap raw key of group, group id, side, captive, uid, name, role description, group leader flag and team colour skips rebuilding the tuple, so a name-only change is still written. A stamp from the sampler frame keeps the row in that frame's group.
    Parameter(s):
        0: Object <OBJECT>
        1: Man classification <BOOL> (Optional, default false)
        2: UTC stamp <ARRAY> (Optional)
    Return Value:
        None
    Example:
        [player, true, []] call uksf_telemetry_fnc_captureIdentity
*/
params ["_unit", ["_man", false], ["_stamp", []]];
if (!local _unit || {isNull _unit}) exitWith {};
private _group = group _unit;
private _groupId = if (isNull _group) then {""} else {groupId _group};
private _name = "";
private _uid = "";
private _role = "";
private _leader = 0;
private _team = "";
if (_man) then {
    _name = name _unit;
    _uid = getPlayerUID _unit;
    _role = roleDescription _unit;
    _leader = parseNumber (_unit isEqualTo leader _group);
    _team = assignedTeam _unit;
};
private _raw = [_group, _groupId, side _unit, captive _unit, _uid, _name, _role, _leader, _team];
if (_raw isEqualTo (_unit getVariable [QGVAR(identityRaw), []])) exitWith {};
_unit setVariable [QGVAR(identityRaw), _raw];
private _tuple = [typeOf _unit, str side _unit, _groupId, _name, _uid, _role, parseNumber (captive _unit), _leader, _team];
_unit setVariable [QGVAR(identity), _tuple];
[14, [netId _unit] + _tuple, _stamp] call FUNC(eventEmit);
[typeOf _unit, "CfgVehicles", _stamp] call FUNC(captureClass);
