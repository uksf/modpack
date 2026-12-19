# Lifecycle harness

Runs server lifecycle scenarios (stop, restart, save, capture, admission) against an isolated local UKSF API and a fresh `LifecycleTest-<run>` server record. Each scenario launches a real dedicated server and, when the scenario asks for them, headless clients and a player client. Then it checks logs and stored saves.

`node dev_harness/lifecycle/run.js --help` prints the current flags and every scenario with its description. The help text comes from `lib/cli.js`. When this page and the help disagree, the help is right.

## Entrypoints

| Entrypoint | Use |
|---|---|
| `run.js` | Runs one or more scenarios. Every scenario runs through this script. |
| `pack-owner.js` | Packs one scenario mission into a PBO without a run. |

No `run-sN.js` runners exist. `run-s11.js` and the other history runners were removed, so `s11` is not a scenario name. To see the valid names, run `node dev_harness/lifecycle/run.js list`.

## Prerequisites

`run.js` needs all of these. `pack-owner.js` needs only `hemtt` and a packed template PBO.

- Windows with `python` (with `pymongo`), `powershell`, `dotnet`, WSL with `mongod`, and non-elevated Steam for the player client.
- An Arma 3 client install for scenarios that launch a player client, such as `stop` and `capture-medical`. The harness starts `arma3_x64.exe` from `B:/Steam/steamapps/common/Arma 3`. If Arma 3 is installed elsewhere, set the `ARMA` environment variable to its folder.
- `hemtt` on `PATH`. The harness unpacks the mission template with `hemtt utils pbo unpack`.
- A UKSF API checkout that holds `UKSF.Api/appsettings.Development.json`. `LIFECYCLE_API_SETTINGS` overrides the settings path. The settings must hold `appSettings.connectionStrings.database` and the API signing key `appSettings.secrets.tokenKey`. The harness signs its API token with that key.
- A populated `devLocal` source database at the connection string in those settings. `run.js` reads variables from it before the private Mongo starts. It needs `SERVER_PATH_DEV` (the folder with `arma3server_x64.exe`), `MISSIONS_PATH`, and `SERVER_HEADLESS_NAMES`. `SERVER_PATH_PERF` is optional: the harness copies that file into its scratch folder when it exists, else it writes a default `perf.cfg`. The harness replaces `SERVER_PATH_PROFILES` and `SERVER_PATH_CONFIGS` with scratch folders, so their source values are not used. The database must also hold a playable combat unit (branch 0 with a callsign) and a `gameServers` record named `Dev`.
- `SERVER_HEADLESS_NAMES` must hold a comma-separated list of at least as many headless client names as the scenario uses. `stop` and `restart` use 1, and some scenarios use 2, so give at least 2 names. A short list fails with `SERVER_HEADLESS_NAMES needs <n> names, found <m>`.
- A local folder for every entry in the `mods` list of the `Dev` server record. `--uksf` replaces the `@uksf` entry. For each other entry, the harness uses `<mod-root>/<mod name>` when you pass `--mod-root`, else the path stored in the record. A missing folder fails with `mod folders missing`.
- A packed `UKSFTemplate.VR.pbo` in the `MISSIONS_PATH` folder. This repository holds only the unpacked `UKSFTemplate.VR` folder, so pack it or copy it there yourself.
- An `@uksf` build with an `addons` folder, such as the output of `hemtt dev`.
- For `--no-build`: an existing Debug build of the API, `UKSF.Api/bin/Debug/<TargetFramework>/UKSF.Api.dll` in the API checkout.

## run.js options

Required:

- `<scenario...>`: one or more scenario names, or `all`.
- `--api <dir>`: the API checkout.
- `--api-port <port>`: a free port for the isolated API. Port 5510 (the shared API) is refused. Port 5520 (the harness save proxy) is refused when a selected scenario uses the save proxy, such as `terminal-save`.

Optional:

- `--uksf <dir>`: the `@uksf` build. The default is `<repo>/.hemttout/dev`, or `<mod-root>/@uksf` when `--mod-root` is given. In a git worktree, pass the build of that worktree.
- `--mod-root <dir>`: the folder that holds every `@mod` the server loads.
- `--out <dir>`: run output and `run.log`. The default is `~/.agent-scratch/lifecycle/<timestamp>`. There is no `--scratch` flag.
- `--game-port <port>`: the game server port. The default is 2412. A value of 0 also selects the default.
- `--server-api-port <port>`: the first server API port. Each headless client takes the next port. The default is 7100. A value of 0 also selects the default.
- `--no-build`: do not build the API before the run.
- `--allow-focus`: do not push harness Arma windows back when they take focus.

Each value flag takes the next token as its value, whatever it looks like, so a folder name that starts with one or two hyphens works as a path. A value flag at the end of the command line exits 2 with a missing value error.

Pick ports that do not collide with the `Dev` record. The isolated database copies only the `Dev` record from the `gameServers` collection in `devLocal`. `lib/db.py` refuses the test server when its game port equals the `Dev` port, or when its server API range overlaps the `Dev` range. The test server range runs from the server API port up to that port plus the headless client count of the scenario. The `Dev` range runs from its `apiPort` up to that port plus its `numberHeadlessClients`. With a `Dev` record on game port 2412 and server API port 7101, the default game port collides, and the default server API port 7100 collides for every scenario with at least one headless client. A scenario with no headless clients uses only port 7100. Pass free ports for `--game-port` and `--server-api-port`. The examples use 2452 and 7200.

An unknown scenario, an unknown option, a missing required option, port 5510, port 5520 for a save proxy scenario, a missing `--api` folder, or a missing `@uksf` build exits with code 2 before the run starts. The error line comes first, then the full usage text.

## Examples

```bash
node dev_harness/lifecycle/run.js list
node dev_harness/lifecycle/run.js stop --api C:/repos/api --uksf C:/repos/modpack/.hemttout/dev --api-port 5511 --game-port 2452 --server-api-port 7200 --out ~/.agent-scratch/lifecycle/stop
node dev_harness/lifecycle/run.js capture-medical restart --api C:/repos/api --api-port 5511 --game-port 2452 --server-api-port 7200 --no-build
node dev_harness/lifecycle/pack-owner.js owner-capture-smoke UKSFTemplate.VR.pbo owner-capture-smoke.pbo false
```

In the `pack-owner.js` example, `UKSFTemplate.VR.pbo` is a packed template PBO that you supply. The `--no-build` example needs the prebuilt `UKSF.Api.dll` named in the prerequisites.

`run.js` exits 0 when every scenario passed, 1 when a check failed, and 130 when the run was interrupted. The last lines of `run.log` list `PASS` or `FAIL` for each scenario.

## Tests

The unit tests are in `lib/*.test.js`. Run one file with `node --test dev_harness/lifecycle/lib/cli.test.js`.
