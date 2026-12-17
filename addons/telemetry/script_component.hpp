#define COMPONENT telemetry
#define COMPONENT_BEAUTIFIED Telemetry
#include "\u\uksf\addons\main\script_mod.hpp"

#include "\u\uksf\addons\main\script_macros.hpp"

#define COST_START private _areaStart = if (GVAR(measuring)) then {diag_tickTime} else {-1};
#define IS_CAPTURE_OBJECT(obj) (obj isKindOf "ThingX" && {(netId obj) isNotEqualTo "0:0"})
#define COST_END(area) if (_areaStart >= 0) then {GVAR(costs) set [area, (diag_tickTime - _areaStart) + (GVAR(costs) getOrDefault [area, 0])]};

#ifdef CAPTURE_PROFILE
#define PROFILED(name) GVAR(DOUBLES(profiled,name))
#define PROFILE_START(part) private DOUBLES(_profile,part) = diag_tickTime;
#define PROFILE_STOP(part) private DOUBLES(_profileSum,part) = GVAR(profile) getOrDefault [QUOTE(part), [0, 0]]; GVAR(profile) set [QUOTE(part), [(DOUBLES(_profileSum,part) select 0) + diag_tickTime - DOUBLES(_profile,part), (DOUBLES(_profileSum,part) select 1) + 1]];
#else
#define PROFILED(name) FUNC(name)
#define PROFILE_START(part)
#define PROFILE_STOP(part)
#endif
