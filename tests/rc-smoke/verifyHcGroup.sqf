params ["_run", "_case", "_payload"];
private _tagged = allUnits select {
    (_x getVariable ["arun_run", ""]) isEqualTo _run
    && {(_x getVariable ["arun_case", ""]) isEqualTo _case}
};
if ((count _tagged) isNotEqualTo 1) exitWith {false};
private _unit = _tagged select 0;
private _unitOwner = owner _unit;
private _headlessClients = (allPlayers select {_x isKindOf "HeadlessClient_F"}) + ((entities "HeadlessClient_F") select {isPlayer _x});
_unitOwner > 2
&& {(groupOwner (group _unit)) isEqualTo _unitOwner}
&& {(_headlessClients findIf {(owner _x) isEqualTo _unitOwner}) >= 0}
