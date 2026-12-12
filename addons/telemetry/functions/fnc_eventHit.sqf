#include "\u\uksf\addons\telemetry\script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 2 from a HitPart payload. The projectile is the element carrying the shot sequence.
    Parameter(s):
        0: HitPart payload <ARRAY>
    Return Value:
        None
    Example:
        [_this] call uksf_telemetry_fnc_eventHit
*/
params ["_hits"];
if !(_hits isEqualType [] && {_hits isNotEqualTo []}) exitWith {};
private _rows = if (_hits isNotEqualTo [] && {(_hits select 0) isEqualType []}) then {_hits} else {[_hits]};
{
    private _shot = objNull;
    private _target = objNull;
    private _position = [0, 0, 0];
    private _selections = [];
    private _first = _x param [0, objNull];
    if (_first isEqualType objNull && {_first getVariable [QGVAR(shotSeq), 0] > 0}) then {
        _shot = _first;
        _target = _x param [1, objNull];
        _position = _x param [3, [0, 0, 0]];
        _selections = _x param [6, []];
    } else {
        _target = _first;
        _shot = _x param [2, objNull];
        _position = _x param [3, [0, 0, 0]];
        _selections = _x param [5, []];
    };
    if !(_position isEqualType []) then {_position = [0, 0, 0]};
    if !(_selections isEqualType []) then {_selections = []};
    if (isNull _target) then {_selections = []};
    private _seq = if (_shot isEqualType objNull) then {_shot getVariable [QGVAR(shotSeq), 0]} else {0};
    private _targetId = if (_target isEqualType objNull && {!isNull _target}) then {netId _target} else {""};
    [2, [_seq, _targetId, _position select 0, _position select 1, _position select 2, _selections]] call FUNC(eventEmit);
} forEach _rows;
