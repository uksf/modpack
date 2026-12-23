#define COMPONENT telemetry
#define COMPONENT_BEAUTIFIED Telemetry
#include "\u\uksf\addons\main\script_mod.hpp"

#include "\u\uksf\addons\main\script_macros.hpp"

#define COST_START private _areaStart = if (GVAR(measuring)) then {diag_tickTime} else {-1};
#define IS_CAPTURE_OBJECT(obj) (obj isKindOf "ThingX" && {(netId obj) isNotEqualTo "0:0"})
#define COST_END(area) if (_areaStart >= 0) then {GVAR(costs) set [area, (diag_tickTime - _areaStart) + (GVAR(costs) getOrDefault [area, 0])]};
