#include "script_component.hpp"

class CfgPatches {
    class ADDON {
        name = COMPONENT_NAME;
        units[] = {
            QGVAR(moduleAmbientArtillery),
            QGVAR(moduleSpawnArea),
            QGVAR(moduleDynamicPatrolExcludeArea),
            QGVAR(moduleDynamicPatrolIncludeArea),
            QGVAR(moduleDynamicPatrolArea)
        };
        weapons[] = {};
        requiredVersion = 2.18;
        requiredAddons[] = {
            "uksf_common"
        };
        author = QUOTE(UKSF);
        authors[] = { "Beswick.T" };
        url = URL;
        VERSION_CONFIG;
    };
};

#include "CfgEventHandlers.hpp"
#include "Cfg3den.hpp"
#include "CfgVehicles.hpp"
