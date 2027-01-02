#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Checks if an object is ACE cargo of an object that is itself saved.
        The carrier's record then holds the object, at any depth of nested
        cargo, so the object must not also keep a record of its own.

    Parameter(s):
        0: Object <OBJECT>
        1: Capture token the running save put on every object it saves <NUMBER>

    Return Value:
        Object is saved in a carrier's record <BOOLEAN>

    Example:
        [_crate, _token] call uksf_persistence_fnc_isSavedAsCargo
*/
params ["_object", "_token"];

private _carrier = attachedTo _object;
if (isNull _carrier || {!(_object in (_carrier getVariable ["ace_cargo_loaded", []]))}) exitWith {false};
if !(isNull (attachedTo _carrier)) exitWith {[_carrier, _token] call FUNC(isSavedAsCargo)};

alive _carrier
&& {(_carrier getVariable [QGVAR(persistenceID), ""]) != ""}
&& {(_carrier getVariable [QGVAR(captureToken), -1]) isEqualTo _token}
