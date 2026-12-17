#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 43 when a door or gate near the player opens or closes. Each building within 30 m is checked once a second. A door counts as open above half its animation phase. The first check of a building in a capture generation writes only its open doors, because doors start closed. Each client near a building writes its own rows, so readers merge rows for the same building, door and state.
    Parameter(s):
        None
    Return Value:
        None
    Example:
        call uksf_telemetry_fnc_captureDoors
*/
private _origin = cameraOn;
if (isNull _origin) exitWith {};
{
    private _building = _x;
    private _class = typeOf _building;
    private _sources = GVAR(doorSources) getOrDefault [_class, nil];
    if (isNil "_sources") then {
        _sources = ("(toLowerANSI configName _x) regexMatch 'door_[0-9]+_source'" configClasses (configOf _building >> "AnimationSources")) apply {configName _x};
        GVAR(doorSources) set [_class, _sources];
    };
    if (_sources isNotEqualTo []) then {
        private _states = _sources apply {parseNumber ((_building animationSourcePhase _x) > 0.5)};
        (_building getVariable [QGVAR(doors), [-1, []]]) params ["_generation", "_last"];
        private _first = _generation != GVAR(doorsGeneration);
        if (_first || {_states isNotEqualTo _last}) then {
            _building setVariable [QGVAR(doors), [GVAR(doorsGeneration), _states]];
            private _position = getPosASL _building;
            {
                if (_first && {_x == 1} || {!_first && {_x != (_last select _forEachIndex)}}) then {
                    [43, [netId _building, _class, _sources select _forEachIndex, _x] + _position, GVAR(captureFrameStamp)] call FUNC(eventEmit);
                };
            } forEach _states;
        };
    };
} forEach nearestObjects [_origin, ["House"], 30];
