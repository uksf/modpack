# AGENTS.md

## Project Overview

UKSF Modpack — a collection of Arma 3 addons (mods) for the UKSF community, built on the CBA (Community Base Addons) framework following ACE3/ACRE2 conventions. The primary language is **SQF**, Bohemia Interactive's scripting language for Arma 3. Config files use Arma's C-like class definition syntax (`.cpp`/`.hpp`).

- **Prefix**: `uksf`
- **Main prefix (P-drive path segment)**: `u` → full path: `\u\uksf\addons\<component>\`
- **Build tool**: HEMTT for all addon builds and validation (`hemtt.toml`). `hemtt` is on PATH — invoke directly.
- **Version source of truth**: `addons/main/script_version.hpp` (`MAJOR.MINOR.PATCHLVL`).

## Knowledge and skills

Install the UKSF agent kit from [`uksf/agents`](https://github.com/uksf/agents). Its README has the steps for Claude Code and pi. Read the `uksf-knowledge` skill before non-trivial work. These pages matter most here:
- `references/entities/arma3-modpack-stack.md`: start page. Toolchain, CBA macros, lint rules, and which topic page answers which question
- `references/concepts/sqf-command-behaviour.md` and `references/concepts/arma-locality-and-headless-clients.md`: SQF traps and where code must run
- `references/concepts/arma-config-patching.md`: silent config-merge failures that `hemtt check` misses, and how to validate a config change in game
- `references/concepts/cba-settings.md`: which setting value wins, and why a test run can show the default
- `references/concepts/arma-pbo-models-and-dependency-patching.md`: the manifests under `patches/`
- `references/concepts/sqf-code-review-criteria.md`: what to check when you review SQF

Skills: `arma-config-syntax` (before editing any `.cpp`/`.hpp`), `arma-config-cache` (static class/inheritance lookups in the released config export — prefer over launching the game), `sqf-command-lookup` (SQF), `arma-dev-test-server` (verify SQF ingame). Set your local paths first with `uksf-setup`.

## Build and Validation Commands

Build and validate using HEMTT:

```bash
# Build dev PBOs (HEMTT, from project root)
hemtt dev

# Full build (release)
hemtt build

# Validate SQF and config syntax (HEMTT check)
hemtt check
```

**CI (GitHub Actions on push/PR)**: runs `hemtt check` for linting, `hemtt build` for compilation, and BOM check.

## Key Validation Rules

- **No tabs** — spaces only in all `.sqf`, `.cpp`, `.hpp` files (validators flag tabs as errors)
- **Semicolons after closing braces** — `};` not `}` when ending code blocks in SQF
- **Balanced brackets** — validators check `()`, `[]`, `{}` balance
- **No BOM** — files must not have byte order marks
- **No unneeded `!` (not)** — use `isNotEqualTo` instead of `!(... isEqualTo ...)`. HEMTT lints this as `L-S19 Unneeded Not`

## Architecture

### How It Works

The game reads `config.cpp` files — this is the entry point for everything. Configs define addon metadata (`CfgPatches`), register event handlers (`CfgEventHandlers`), and override/extend game classes (`CfgVehicles`, `CfgWeapons`, etc.). From there, XEH event handlers bootstrap SQF functions that implement the actual behavior.

Most development work falls into two categories:
1. **Config overrides** — modifying existing game/mod classes in `.cpp`/`.hpp` files (vehicles, weapons, equipment, factions)
2. **SQF functions** — writing new scripted functionality in `functions/fnc_*.sqf` files

### Addon Structure

Each addon lives in `addons/<component>/` and compiles to `addons/uksf_<component>.pbo`. The `loadorder` addon declares all external mod dependencies and forces load ordering. The `main` addon provides shared macro definitions, versioning, and mod metadata. All other addons depend on `uksf_main` or `uksf_common`.

Standard addon layout:
```
addons/<component>/
  $PBOPREFIX$              # Contains path: u\uksf\addons\<component>
  script_component.hpp     # Defines COMPONENT, includes script_mod.hpp and script_macros.hpp
  config.cpp               # CfgPatches (addon metadata), includes other Cfg*.hpp files
  CfgEventHandlers.hpp     # XEH registration (Extended Event Handlers)
  XEH_preStart.sqf         # Runs once at game start — includes XEH_PREP.hpp
  XEH_preInit.sqf          # Runs at mission start before init — PREP functions, register events, init vars
  XEH_postInit.sqf         # Runs after mission init — keybinds, player event handlers, per-frame handlers
  XEH_PREP.hpp             # List of PREP(functionName) calls
  initSettings.sqf         # CBA settings registration (CBA_fnc_addSetting / CBA_settings_fnc_init)
  functions/               # SQF function files: fnc_<name>.sqf
  data/                    # Textures, models, previews
```

Addons without scripted behavior (config-only, e.g. `gear`, `units`, `weapons`) may omit XEH files and functions/.

### Dependency Chain

`loadorder` (external deps) → `main` (macros, version) → `common` (shared utilities) → feature addons

### Ownership and patch mechanism

Before you plan a fix for the Typhoon (`EAWS_EF2000`), another aircraft, or a model inside a dependency PBO, find the owner and the mechanism in this table. Then read the addon layout, the existing manifests under `patches/`, and the patcher operation list.

| Content | Owner | Mechanism |
|---|---|---|
| UKSF weapon, ammo, and magazine additions and tweaks used by UKSF factions and units, and new fixes to the Typhoon weapons (`EAWS_*` classes) | `addons/weapons` (`CfgWeapons.hpp`, `CfgAmmo.hpp`, `CfgMagazines.hpp`, `weaponSets/`, `magazineSets/`) | Config patch |
| Config fixes to other third-party classes that no row above covers, such as `CUP_arifle_SCAR_Base` or `RIM162_M32` | `addons/patches/<mod>/`, such as `cup_weapons` or `hafm_navy` | Config patch |
| UKSF aircraft (`uksf_air_*` classes, such as `uksf_air_typhoon_raf`) | The separate `uksf_air` repository and mod, not this repository | Config patch in `uksf_air` |
| Aircraft that belong to a faction or content addon in this repository, such as `Inegal_Jet_A149` or `UKSF_KRAMPUS_LITTLEBIRD_TRANSPORT` | The faction addon that defines them, such as `addons/inegal`, `addons/krampus`, or `addons/acr` | Config patch |
| A model, texture, or file inside a third-party PBO | `patches/<mod folder>/<pbo name>.pbo.json`, for example `patches/@uksf_dependencies/EAWS_EF2000.pbo.json` | Ordered `uksf-patcher` operations on the pristine PBO, pinned by `pristineSha256` |

To route a class, use these steps in order:

1. If an addon in this repository already defines or overrides the class, edit it in that addon. Find the addon with a grep for the class name under `addons/`.
2. If no addon does, use the first table row that matches. For example, `EAWS_BK27` goes to `addons/weapons`, `CUP_arifle_SCAR_Base` goes to `addons/patches/cup_weapons`, and `RIM162_M32` goes to `addons/patches/hafm_navy`.

Model rules:

- Change a `.p3d` only with model operations, such as `set-animation-source`, `translate-selection`, `remove-faces`, or `add-mesh`. Never ship a whole replacement `.p3d` through `replace-file`. The one `replace-file` here replaces a `config.bin` (`LSR_patch_contact_in_cup_c.pbo.json`).
- A `.p3d` next to a manifest is a mesh source for `add-mesh` (the `L118_muzzle*.p3d` files that `tbd_m119_m119.pbo.json` reads). Large operation data can sit in a subfolder, such as `patches/@uksf_dependencies/EAWS_EF2000/`.
- HEMTT does not apply the manifests: `.github/workflows/arma.yml` runs only `hemtt check`, `hemtt build`, and a BOM check. The release build applies them outside this repository.
- The `uksf-knowledge` page `arma-pbo-models-and-dependency-patching.md` says where the patcher lives. Its source is `uksf/tooling` (`patcher/src/engine_ops.rs` lists every operation and its keys), the C# `uksf/uksf-patcher` repository and its `OpRegistry.cs` are frozen, and the `uksf/api` build step `BuildStepPatchDependencies` runs `uksf-patcher apply` and `verify`. This repository cannot confirm those facts. Read that page and the operation list before you plan a model fix.
- `tools/odol` (in `uksf_air`, not in this repository) is not used by this repository's build, and its output does not ship with this mod. Do not use its recipes for a fix. Port the change to `uksf-patcher` operations in a manifest here.

Dependency rule: `uksf_air` may depend on this modpack. Do not add a new modpack dependency on `uksf_air`. When a fix needs `uksf_air` content, put the fix in `uksf_air`.

The existing hard load dependency is this one:

- `addons/arsenal/config.cpp` lists `uksf_air_tracking` in `requiredAddons`.

These existing references to `uksf_air` are not load dependencies:

- `addons/radios/XEH_preInit.sqf` and `addons/zeus/functions/fnc_paradrop.sqf` use `QAIRGVAR` class-name strings at runtime.
- Patch manifests point model textures at `uksf_air` files, such as `\u\uksf_air\addons\typhoon\data\` in `EAWS_EF2000.pbo.json`. `a400m.pbo.json` binds a model animation to the `uksf_air_a400_toe_hide` source, and `Marbit_Turret_Enhanced.pbo.json` inserts a check for the `uksf_air_reaper_raf` class.

### Configuration Modes

`addons/main/script_configuration.hpp` defines `CONFIGURATION` as one of `'development'`, `'rc'`, or `'release'`. The `optionals/rc/` addon is built for release candidate testing. Macros `CONFIGURATION_IS_DEVELOPMENT`, `CONFIGURATION_IS_RC`, `CONFIGURATION_IS_RELEASE` are available for conditional logic.

### Rust Extension (extension/)

A Rust-based Arma extension DLL (`uksf_x64.dll`) at the project root: UKSF API HTTP transport, NPC positional audio, whisper STT. HEMTT copies the committed binary but never compiles it, so `hemtt dev` and `hemtt build` ship whatever DLL is on disk. **Any change under `extension/` must be built and the binary copied to the project root, or the change is invisible in game:**

```bash
cmd //c "tools\build_extension.bat --release"          # vcvars64 + LLVM env for whisper-rs bindgen
cp extension/target/release/uksf_x64.dll uksf_x64.dll   # HEMTT packages the root copy
hemtt dev
```

The Linux server build `uksf_x64.so` sits beside the DLL. It carries the server commands only: audio, STT, `pressSpace` and `npcVoices` are client features and compile on Windows only (`client_commands.rs`). Build it on Linux (WSL works) with `cargo build --release` in `extension/`, then copy `target/release/libuksf_x64.so` to `uksf_x64.so` at the project root. Rebuild both binaries when server-side code changes.

Plain `cargo build` on Windows fails or silently produces broken bindings: whisper-rs-sys runs bindgen, which needs MSVC/Windows SDK headers on `INCLUDE` and clang's builtin headers. Commit the rebuilt DLL with the source change. A missing command shows up in game as `callExtension` returning `["", 1, 0]` — arma-rs return code 1 is command-not-found, not a runtime error.

## CBA Macro System

All SQF and config files must `#include "script_component.hpp"` as their first line. This pulls in the macro system via `script_mod.hpp` → `script_macros.hpp` → CBA's `script_macros_common.hpp` and `script_xeh.hpp`.

### Critical Macros

| Macro | Expands to | Usage |
|-------|-----------|-------|
| `ADDON` | `uksf_<component>` | Addon class name in CfgPatches |
| `COMPONENT` | raw component name | Defined in each script_component.hpp |
| `GVAR(name)` | `uksf_<component>_name` | Component-scoped global variable |
| `QGVAR(name)` | `"uksf_<component>_name"` | Quoted string version of GVAR |
| `EGVAR(other,name)` | `uksf_other_name` | Cross-component variable reference |
| `QEGVAR(other,name)` | `"uksf_other_name"` | Quoted string cross-component reference |
| `FUNC(name)` | `uksf_<component>_fnc_name` | Reference to function in current component |
| `EFUNC(other,name)` | `uksf_other_fnc_name` | Reference to function in another component |
| `DFUNC(name)` | `uksf_<component>_fnc_name` | For function definition (used in PREP) |
| `PREP(name)` | Compiles `functions/fnc_name.sqf` | Function preparation (called in XEH_PREP.hpp) |
| `QPATHTOF(path)` | Quoted path to file in addon | File path resolution |
| `QUOTE(x)` | `"x"` | String quoting |
| `ARR_N(...)` | comma-separated args | Required when passing arrays inside macros (ARR_2 through ARR_17) |

### script_component.hpp Template

```cpp
#define COMPONENT mycomponent
#define COMPONENT_BEAUTIFIED My Component
#include "\u\uksf\addons\main\script_mod.hpp"

// #define DEBUG_MODE_FULL
// #define DISABLE_COMPILE_CACHE
// #define CBA_DEBUG_SYNCHRONOUS

#include "\u\uksf\addons\main\script_macros.hpp"
```

## Naming Conventions

- **No abbreviated variable names** — use full, descriptive names (e.g. `_position` not `_pos`, `_vehicle` not `_veh`, `_distance` not `_dist`). Clarity over brevity.
- **UK English spelling** — use `visualise`, `colour`, `behaviour`, `centre`, `defence`, etc. in all user-facing strings, comments, and identifiers.

## SQF Code Conventions

### Function File Pattern

Every function file follows this structure:
```sqf
#include "script_component.hpp"
/*
    Author:
        Name

    Description:
        What the function does

    Parameter(s):
        0: Description <TYPE>
        1: Description <TYPE> (Optional)

    Return Value:
        Description

    Example:
        [_param1, _param2] call uksf_<component>_fnc_<name>
*/
params [["_param1", defaultValue], ["_param2", defaultValue, [typeCheck]]];

// Function body
```

### Event System

Uses CBA event handlers for inter-component and networked communication:
```sqf
// Register event handler (in XEH_preInit.sqf)
[QGVAR(eventName), {call FUNC(handler)}] call CBA_fnc_addEventHandler;

// Fire events
[QGVAR(eventName), [args]] call CBA_fnc_localEvent;      // Local machine only
[QGVAR(eventName), [args]] call CBA_fnc_globalEvent;      // All machines
[QGVAR(eventName), [args]] call CBA_fnc_serverEvent;      // Server only

// Cross-component events use QEGVAR
[QEGVAR(common,addObjectsToCurators), [[objects]]] call CBA_fnc_serverEvent;
```

### Execution Context Patterns

```sqf
if (isServer) then { /* server-only logic */ };
if (hasInterface) then { /* player client logic */ };
if (!isServer && !hasInterface) then { /* headless client */ };
if (is3DEN) then { /* Eden Editor only */ };
if (isMultiplayer) then { /* MP only */ };
```

### CBA Settings

Settings registered in `initSettings.sqf` using:
```sqf
[QGVAR(settingName), "CHECKBOX", ["Display Name", "Tooltip"], ["UKSF", QUOTE(COMPONENT_BEAUTIFIED)], defaultValue, scope] call CBA_fnc_addSetting;
// scope: 0 = client, 1 = server, 2 = mission
```

### XEH_preInit.sqf Skeleton

```sqf
#include "script_component.hpp"

ADDON = false;

#include "XEH_PREP.hpp"

// Register CBA events, initialize variables, include settings
#include "initSettings.sqf"

ADDON = true;
```

The `ADDON = false; ... ADDON = true;` pattern is mandatory — CBA uses this to track initialization state.

### Per-Frame Handler (PFH) Pattern

PFH callbacks receive `[_args, _idPFH]` as `_this`. Always destructure with `params`:

```sqf
[{
    params ["_args", "_idPFH"];
    _args params ["_group", "_vehicle", "_expiryTime"];

    if (isNull _group || {!alive _vehicle}) exitWith {
        [_idPFH] call CBA_fnc_removePerFrameHandler;
    };

    // ... per-tick logic ...
}, 5, [_group, _vehicle, _expiryTime]] call CBA_fnc_addPerFrameHandler;
```

**Rules:**
- Use `params ["_args", "_idPFH"]` — do NOT use `_thisArgs`, `_thisHandle`, or bare `params` on PFH args
- Use `_idPFH` to remove the handler, never `_thisHandle`
- For function-reference PFHs (e.g. `[FUNC(myLoop), 10] call CBA_fnc_addPerFrameHandler`), the function receives the same `[_args, _idPFH]` structure

### Other Scheduler Patterns

```sqf
// Delayed execution
[{/* code */}, [args], delay] call CBA_fnc_waitAndExecute;
```

### SQF Scoping: No Lexical Closures

SQF uses **dynamic scoping**. Code blocks (`{...}`) are NOT closures — they do not capture the defining scope's private variables. When a code block is stored and called later (e.g. registered as a callback, stored in a hashmap, passed to a PFH), any `private` variables from the original scope will be `nil`.

```sqf
// BROKEN — _myData is nil when the callback executes later
private _myData = [1, 2, 3];
private _fnc_callback = { count _myData };  // _myData looked up in CALLING scope, not here

// CORRECT — use GVAR for data that callbacks need
GVAR(myData) = [1, 2, 3];
private _fnc_callback = { count GVAR(myData) };  // GVAR is globally accessible
```

This applies to: CBA event handlers, PFH callbacks, debug provider draw functions, `CBA_fnc_waitAndExecute` callbacks, and any code block stored for later execution.

## SQF Lint Rules (HEMTT)

These are enforced by `hemtt check`. Write code that passes without warnings:

| Rule | Wrong | Right |
|------|-------|-------|
| L-S19: Unneeded Not | `!(_x isEqualTo [])` | `_x isNotEqualTo []` |
| L-S18: Vehicle check | `vehicle _x == _x` | `isNull objectParent _x` |
| L-S18: In vehicle | `vehicle _x != _x` | `!isNull objectParent _x` |
| L-S19: Unneeded Not | `!(condition)` | Restructure to avoid double negation |

General principle: use `isNotEqualTo` instead of `!(... isEqualTo ...)`, and `objectParent` instead of comparing `vehicle _x` to `_x`.

### Custom Macros (defined in script_macros.hpp)

- `WHITELISTED` / `ADMIN_OR_WHITELISTED` — permission checks against UID whitelist
- `ALL_PLAYERS` — all players minus headless clients
- `MACRO_ADDWEAPON`, `MACRO_ADDITEM`, `MACRO_ADDMAGAZINE`, `MACRO_ADDBACKPACK` — inventory config shortcuts
- `DEPRECATE_CLASS(CLASS,BASE)` / `HIDE_CLASS(CLASS,BASE)` — mark classes as deprecated/hidden
- `INVENTORY_EMPTY` / `RESET_INVENTORY` — clear vehicle inventory configs
- `DEBUG` / `DEBUG_1..8` — conditional debug logging (enabled via `DEBUG_MODE_FULL`)
- `UKSF_DEPRECATED(old,version,new)` — runtime deprecation warnings

## SQF Reference Documentation

- **Scripting Commands**: https://community.bistudio.com/wiki/Category:Arma_3:_Scripting_Commands
- **Event Handlers**: https://community.bistudio.com/wiki/Arma_3:_Event_Handlers

## Adding a New Addon

1. Create `addons/<name>/` directory
2. Create `$PBOPREFIX$` containing `u\uksf\addons\<name>`
3. Create `script_component.hpp` with `COMPONENT` and `COMPONENT_BEAUTIFIED` defines
4. Create `config.cpp` with `CfgPatches` class declaring `requiredAddons[] = {"uksf_common"};`
5. If scripted: create `CfgEventHandlers.hpp`, `XEH_preStart.sqf`, `XEH_preInit.sqf`, `XEH_PREP.hpp`
6. Place functions in `functions/fnc_<name>.sqf` and register with `PREP(<name>)` in `XEH_PREP.hpp`
7. Settings go in `initSettings.sqf`, included from `XEH_preInit.sqf`
