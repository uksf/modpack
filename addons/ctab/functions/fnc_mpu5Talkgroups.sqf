#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Returns the MPU-5 talk groups as combo entries.

    Parameter(s):
        None

    Return Value:
        Entries as ["TG n", n] pairs for talk groups 1 to 16 <ARRAY>

    Example:
        call uksf_ctab_fnc_mpu5Talkgroups
*/

private _talkgroups = [];
for "_talkgroup" from 1 to MPU5_TALKGROUPS do {
    _talkgroups pushBack [format ["TG %1", _talkgroup], _talkgroup];
};
_talkgroups
