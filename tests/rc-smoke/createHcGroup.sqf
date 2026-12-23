params ["_run", "_case", "_payload"];
private _group = createGroup west;
private _unit = _group createUnit ["B_Soldier_F", [3200, 3000, 0], [], 0, "NONE"];
_group setVariable ["arun_run", _run, true];
_unit setVariable ["arun_run", _run, true];
_unit setVariable ["arun_case", _case, true];
!isServer && {!hasInterface} && {local _group} && {local _unit} && {(count units _group) isEqualTo 1}
