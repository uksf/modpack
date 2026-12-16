#include "script_component.hpp"

[{
    if (isServer) then {
        if (GVAR(dataSaved)) then {
            call FUNC(loadServerData);

            [{
                GVAR(apiLoadComplete)
            }, {
                if (isNil QGVAR(apiLoadedSession)) then {
                    WARNING("API proofing: no session data received — comparison skipped");
                } else {
                    [GVAR(apiLoadedSession), GVAR(profileSnapshot)] call FUNC(compareApiSession);
                    GVAR(apiLoadedSession) = nil;
                };
                GVAR(profileSnapshot) = nil;
            }, [], 60, {
                ERROR("API proofing load timed out after 60 seconds — comparison skipped");
                GVAR(profileSnapshot) = nil;
            }] call CBA_fnc_waitUntilAndExecute;
        } else {
            INFO("No data saved, loading finished");
            GVAR(objectLoadDone) = true;
            GVAR(loaded) = true;
            [QGVAR(loadingFinished), []] call CBA_fnc_localEvent;
        };
    };

    if (hasInterface) then {
        call FUNC(addPersistenceActions);

        LOG("Requesting player redeploy data");
        [QGVAR(requestRedeployData), [player]] call CBA_fnc_serverEvent;
    };
}] call CBA_fnc_execNextFrame;
