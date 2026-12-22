#define COMPONENT main
#include "\u\uksf\addons\main\script_mod.hpp"
#include "\u\uksf\addons\main\script_macros.hpp"
params ["_owner"];
SERVER_COMMAND serverCommand format ["#kick %1", _owner]
