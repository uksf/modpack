#include "script_component.hpp"
/*
    Author:
        Faction Forge, Santa's Little Helpers

    Description:
        Applies the class face, voice, name and insignia to a local soldier

    Parameter(s):
        See params

    Return Value:
        None

    Example:
        call uksf_krampus_fnc_ff_identityUnit
*/
params ["_u"];
if (!local _u || {!alive _u} || {_u getVariable ["FF_identityDone", false]} || {_u getVariable ["FF_noIdentity", false]}) exitWith {};
private _c = configOf _u;
private _id = getArray (_c >> "FF_identity");
private _ins = getText (_c >> "FF_insignia");
private _tex = getArray (_c >> "FF_textures");
if (count _id < 4 && {_ins == ""} && {count _tex < 2}) exitWith {};
if (count _tex >= 2 && {uniform _u == (_tex # 0)} && {!(_u getVariable ["FF_randomTex", false])}) then {
    {_x params ["_i", "_t"]; if (is3DEN) then {_u setObjectTexture [_i, _t]} else {_u setObjectTextureGlobal [_i, _t]}} forEach (_tex select [1]);
};
_u setVariable ["FF_identityDone", true];
if (count _id >= 4) then {
    _id params ["_face", "_spk", "_pitch", "_name"];
    if (is3DEN) then {
        if (_face != "") then {_u setFace _face};
        if (_spk != "") then {_u setSpeaker _spk};
        if (_name != "") then {_u setName _name};
    } else {
        [_u, _face, _spk, _pitch, "", _name] call BIS_fnc_setIdentity;
    };
};
if (_ins != "" && {isClass (configFile >> "CfgUnitInsignia" >> _ins)}) then {[_u, _ins] call BIS_fnc_setUnitInsignia};
