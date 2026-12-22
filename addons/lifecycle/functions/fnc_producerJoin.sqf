#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Accepts a producer whose open is confirmed. Before freeze the freeze
        takes it from the capture membership. After freeze it joins once,
        while the terminal command has not started and either the phase is
        freeze, capture or drain, or the phase is shutdown after a drain that
        does not require upload. A refused open is not recorded. An accepted
        open with a role is reported once.

    Parameter(s):
        0: Owner <NUMBER>
        1: Producer id <NUMBER>
        2: Role <STRING> (Optional)

    Return Value:
        true when the producer is or will be in the drain <BOOL>

    Example:
        [3, 9, "client"] call uksf_lifecycle_fnc_producerJoin
*/
params ["_owner", "_producerId", ["_role", ""]];

private _beforeFreeze = GVAR(phase) in ["", "admitStop"];
private _joins = !_beforeFreeze && {!GVAR(commandStarted)} && {
    GVAR(phase) in ["freeze", "capture", "drain"]
    || {GVAR(phase) isEqualTo "shutdown" && {!isNil QGVAR(drain)} && {!(GVAR(drain) get "upload")}}
};
private _accepted = _beforeFreeze || _joins;
if (_accepted && {_role isNotEqualTo ""} && {!(_producerId in GVAR(announced))}) then {
    GVAR(announced) set [_producerId, _role];
    ["producer", [["id", _producerId], ["role", _role]]] call FUNC(report);
};
if (_joins && {!(_producerId in GVAR(producerOwners))}) then {
    GVAR(producers) pushBack [_owner, _producerId];
    GVAR(producerOwners) set [_producerId, _owner];
    if (!isNil QGVAR(drain)) then {
        (GVAR(waiting) getOrDefaultCall [_owner, {[]}, true]) pushBack _producerId;
    };
    INFO_2("producer joined %1 %2",_owner,_producerId);
};
_accepted
