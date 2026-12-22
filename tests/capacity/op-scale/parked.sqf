/*
    Author:
        UKSF
    Description:
        Park empty vehicles in rows on the server.
    Parameter(s):
        0: Run identifier <STRING>
        1: Case identifier <STRING>
        2: Number of vehicles <STRING>
    Return Value:
        Number of vehicles created <NUMBER>
    Example:
        ["run", "scenario", "90"] call compile preprocessFileLineNumbers "actions\parked.sqf"
*/
params ["", "", "_payload"];
private _count = parseNumber _payload;
private _classes = ["B_MRAP_01_F", "B_Truck_01_transport_F", "O_MRAP_02_F", "C_Offroad_01_F", "B_Quadbike_01_F"];
private _created = 0;
for "_index" from 0 to (_count - 1) do {
    private _position = [3700 + 25 * (_index mod 10), 3700 + 25 * floor (_index / 10), 0];
    private _vehicle = createVehicle [_classes select (_index mod count _classes), _position, [], 0, "CAN_COLLIDE"];
    if (!isNull _vehicle) then {_created = _created + 1};
};
_created
