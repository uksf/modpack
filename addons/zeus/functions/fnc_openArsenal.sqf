#include "script_component.hpp"
/*
    Author:
        Tim Beswick

    Description:
        Opens arsenal of target unit and sends log to server

    Parameter(s):
        0: Unit <OBJECT> (Optional)

    Return Value:
        None

    Example:
        [_unit] call uksf_zeus_fnc_openArsenal
*/
params [["_unit", BIS_fnc_initCuratorAttributes_target]];

(findDisplay -1) closeDisplay 1;
[_unit, _unit, true] call ace_arsenal_fnc_openBox;
[QEGVAR(common,log), [format ["%1 opened Arsenal on %2", name player, name _unit]]] call CBA_fnc_serverEvent;

["ace_arsenal_displayClosed", {
    [_thisType, _thisId] call CBA_fnc_removeEventHandler;
    private _unit = _thisArgs;
    private _loadout = [_unit] call CBA_fnc_getLoadout;
    private _units = [_unit] call zen_attributes_fnc_getAttributeEntities;
    {[_x, _loadout] call CBA_fnc_setLoadout} forEach _units;
}, _unit] call CBA_fnc_addEventHandlerArgs;
