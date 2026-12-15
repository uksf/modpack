#define COMPONENT telemetry
#define COMPONENT_BEAUTIFIED Telemetry
#include "\u\uksf\addons\main\script_mod.hpp"

#include "\u\uksf\addons\main\script_macros.hpp"

#ifdef CAPTURE_PROFILE
#define PROFILE_RESULT_START private _fields =
#define PROFILE_RESULT_END ; PROFILE_STOP(build) _fields
#define PROFILED(name) GVAR(DOUBLES(profiled,name))
#define PROFILE_START(part) private DOUBLES(_profile,part) = diag_tickTime;
#define PROFILE_STOP(part) private DOUBLES(_profileSum,part) = GVAR(profile) getOrDefault [QUOTE(part), [0, 0]]; GVAR(profile) set [QUOTE(part), [(DOUBLES(_profileSum,part) select 0) + diag_tickTime - DOUBLES(_profile,part), (DOUBLES(_profileSum,part) select 1) + 1]];
#else
#define PROFILE_RESULT_START
#define PROFILE_RESULT_END
#define PROFILED(name) FUNC(name)
#define PROFILE_START(part)
#define PROFILE_STOP(part)
#endif
