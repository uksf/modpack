uksf_dev_resultPosted = true;
[] spawn {
    private _t = diag_tickTime;
    if (isNil "uksf_persistence_fnc_startShutdown") exitWith {
        [createHashMapFromArray [["old-shutdown", [false, "startShutdown already absent"]]]] call uksf_dev_fnc_postResult;
    };
    call uksf_persistence_fnc_startShutdown;
    [createHashMapFromArray [["old-shutdown", [true, format ["startShutdown returned after %1", diag_tickTime - _t]]]]] call uksf_dev_fnc_postResult;
};
