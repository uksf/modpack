#include "script_component.hpp"
/*
    Author:
        UKSF
    Description:
        Write kind 43 when a door or gate near the player opens or closes. Each building within 30 m is checked once a second. Door sources are door_N_source, door_N_sound_source and door_N_noSound_source, and the row names the door as door_N. A door counts as open when any of its sources is above half its phase. The first check of a building in a capture generation writes only its open doors, because doors start closed. Each client near a building writes its own rows, so readers merge rows for the same building, door and state.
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
    private _doors = GVAR(doorSources) getOrDefault [_class, nil];
    if (isNil "_doors") then {
        private _byDoor = createHashMap;
        {
            private _source = configName _x;
            private _name = toLowerANSI _source;
            if (_name regexMatch "^door_[0-9]+(_sound|_nosound)?_source$") then {
                (_byDoor getOrDefaultCall ["door_" + ((_name splitString "_") select 1), {[]}, true]) pushBack _source;
            };
        } forEach configProperties [configOf _building >> "AnimationSources", "isClass _x", true];
        private _names = keys _byDoor;
        _names sort true;
        _doors = _names apply {[_x, _byDoor get _x]};
        GVAR(doorSources) set [_class, _doors];
    };
    if (_doors isNotEqualTo []) then {
        private _states = _doors apply {parseNumber (((_x select 1) findIf {(_building animationSourcePhase _x) > 0.5}) >= 0)};
        (_building getVariable [QGVAR(doors), [-1, []]]) params ["_generation", "_last"];
        private _first = _generation != GVAR(doorsGeneration);
        if (_first || {_states isNotEqualTo _last}) then {
            _building setVariable [QGVAR(doors), [GVAR(doorsGeneration), _states]];
            private _position = getPosASL _building;
            {
                if (_first && {_x == 1} || {!_first && {_x != (_last select _forEachIndex)}}) then {
                    [43, [netId _building, _class, (_doors select _forEachIndex) select 0, _x] + _position, GVAR(captureFrameStamp)] call FUNC(eventEmit);
                };
            } forEach _states;
        };
    };
} forEach nearestObjects [_origin, ["House"], 30];
