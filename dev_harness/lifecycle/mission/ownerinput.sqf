player allowDamage false;
lc_inputStart = diag_tickTime;
lc_inputHeading = getDir player;
lc_inputPhases = [
    [8, "amovpercmevasraswrfldf", 6, false],
    [10, "amovpknlmstpsraswrfldnon", 0, false],
    [14, "amovppnemstpsraswrfldnon", 0, false],
    [20, "amovpercmrunsraswrfldf", 4.5, false],
    [25, "amovpercmwlksraswrfldf", 1.5, true],
    [30, "amovpercmrunsraswrfldf", 4.5, false]
];
lc_inputHandler = addMissionEventHandler ["EachFrame", {
    if (lc_ownerDone) exitWith {
        removeMissionEventHandler ["EachFrame", lc_inputHandler];
        player switchMove "amovpercmstpsraswrfldnon";
    };
    private _elapsed = diag_tickTime - lc_inputStart;
    private _time = _elapsed mod 30;
    private _heading = lc_inputHeading + 90 * floor (_elapsed / 30);
    ((lc_inputPhases select {_time < (_x select 0)}) select 0) params ["", "_move", "_speed", "_turning"];
    if (_turning && {floor (_time / 0.6) mod 2 == 1}) then {_heading = _heading + 120};
    if (animationState player != _move) then {player switchMove _move};
    player setDir _heading;
    if (_speed > 0) then {
        private _step = _speed * diag_deltaTime;
        private _position = (getPosATL player) vectorAdd [_step * sin _heading, _step * cos _heading, 0];
        _position set [2, 0];
        player setPosATL _position;
    };
}];
