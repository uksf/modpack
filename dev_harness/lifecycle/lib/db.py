import os
import json
import sys
import time
from collections import Counter
from datetime import datetime

from bson import ObjectId
from pymongo import MongoClient

TEST_PREFIX = "LifecycleTest-"


SETTINGS_HINT = "pass UKSF.Api/appsettings.Development.json, the harness settingsPath"


def connection_string(settings_path):
    try:
        with open(settings_path, encoding="utf-8") as handle:
            settings = json.load(handle)
    except (OSError, ValueError) as error:
        raise SystemExit(f"cannot read settings file {settings_path}: {error}; {SETTINGS_HINT}")
    uri = ((settings.get("appSettings") or {}).get("connectionStrings") or {}).get("database") if isinstance(settings, dict) else None
    if not isinstance(uri, str) or not uri.strip():
        raise SystemExit(f"settings file {settings_path} has no appSettings.connectionStrings.database connection string; {SETTINGS_HINT}")
    return uri


def database(settings_path, operation="vars"):
    uri = connection_string(settings_path)
    name = uri.rsplit("/", 1)[1].split("?", 1)[0]
    if name != "devLocal":
        raise SystemExit(f"refusing to touch database {name}: the lifecycle harness only uses devLocal")
    target = os.environ.get("LIFECYCLE_DB_NAME")
    if target:
        if not target.startswith("lifecycle_") or not target.replace("_", "").isalnum():
            raise SystemExit(f"refusing database name {target}")
        target_uri = os.environ.get("LIFECYCLE_DB_URI")
        if not target_uri:
            raise SystemExit("isolated database URI is required")
        return MongoClient(target_uri)[target]
    if operation not in ("vars", "initialise"):
        raise SystemExit("refusing to run without the isolated database")
    return MongoClient(uri)[name]


def plain(value):
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat() + "Z"
    if isinstance(value, dict):
        return {key: plain(item) for key, item in value.items()}
    if isinstance(value, list):
        return [plain(item) for item in value]
    return value


def telemetry_segments(db, args):
    rows = []
    for doc in db.telemetrySegments.find({"runId": args["runId"]}):
        rows.append({
            "producerId": doc.get("producerId", doc.get("ProducerId")),
            "segNo": doc.get("segNo", doc.get("SegNo")),
            "sha256": doc.get("sha256") or doc.get("Sha256") or "",
        })
    return rows


def get_variables(db, keys):
    return {key: (db.variables.find_one({"key": key}) or {}).get("item") for key in keys}


def insert_test_server(db, uksf_path, mod_root, port, api_port, headless_clients, name):
    if not name.startswith(TEST_PREFIX):
        raise SystemExit(f"test server name {name} must start with {TEST_PREFIX}")
    if db.gameServers.find_one({"name": name}):
        raise SystemExit(f"server {name} already exists")
    dev = db.gameServers.find_one({"name": "Dev"})
    api_ports = set(range(api_port, api_port + headless_clients + 1))
    for other in db.gameServers.find():
        other_api = set(range(other["apiPort"], other["apiPort"] + other.get("numberHeadlessClients", 0) + 1))
        if other["port"] == port or api_ports & other_api:
            raise SystemExit(f"test server ports {port}/{api_port} collide with server {other['name']} ({other['port']}/{other['apiPort']})")
    mods = [dict(mod, path=uksf_path if mod["name"] == "@uksf" else os.path.join(mod_root, mod["name"]) if mod_root else mod["path"]) for mod in dev["mods"]]
    missing = [mod["path"] for mod in mods if not os.path.isdir(mod["path"])]
    if missing:
        raise SystemExit(f"mod folders missing: {missing}")
    fields = {
        "name": name,
        "profileName": name,
        "hostName": "UKSF Lifecycle Test",
        "port": port,
        "apiPort": api_port,
        "numberHeadlessClients": headless_clients,
        "mods": mods,
        "serverMods": [],
        "environment": dev["environment"],
        "serverOption": dev["serverOption"],
        "verifySignatures": dev.get("verifySignatures", 0),
        "allowedFilePatching": dev.get("allowedFilePatching", 2),
        "password": dev.get("password", ""),
        "adminPassword": dev.get("adminPassword", ""),
        "order": 99,
        "processId": None,
        "processStartedAt": None,
        "headlessClientProcessIds": [],
        "status": dict(dev["status"], running=False, launching=False, stopPhase=0, players=[]),
    }
    result = db.gameServers.insert_one(fields)
    return {"id": str(result.inserted_id), "password": fields["password"], "mods": [mod["path"] for mod in mods]}


def delete_test_server(db, server_id):
    return {"deleted": db.gameServers.delete_one({"_id": ObjectId(server_id), "name": {"$regex": f"^{TEST_PREFIX}"}}).deleted_count}


def persistence(db, key):
    session = db.persistenceSessions.find_one({"key": key})
    if session is None:
        return None
    players = session.get("players") or {}
    objects = session.get("objects") or []
    return {
        "key": key,
        "objectCount": len(objects),
        "typeCounts": dict(Counter(item.get("type") for item in objects if isinstance(item, dict))),
        "objectIds": sorted(str(item.get("_id")) for item in objects if isinstance(item, dict)),
        "positions": {str(item.get("type")): item.get("position") for item in objects if isinstance(item, dict) and item.get("type") != "Box_NATO_Ammo_F"},
        "markerCount": len(session.get("markers") or []),
        "markerTexts": [m.get("text") for m in (session.get("markers") or []) if isinstance(m, dict)],
        "players": {uid: {"position": state.get("position"), "animation": state.get("animation"), "vehicleState": state.get("vehicleState")} for uid, state in players.items()},
        "savedAt": plain(session.get("savedAt")),
        "saveEnqueuedAt": plain(session.get("saveEnqueuedAt")),
        "sessionIds": plain(session.get("missionSessionIds") or []),
    }


def persistence_document(db, key):
    session = db.persistenceSessions.find_one({"key": key})
    if session is None:
        return None
    session.pop("_id", None)
    return plain(session)


def mission_session(db, session_id):
    return plain(db.missionSessions.find_one({"sessionId": session_id}))


PLAYER_STAT_FIELDS = ["totalShots", "totalHits", "ballisticShots", "ballisticHits", "explosiveShots", "explosiveHits", "kills",
                      "killsByTargetType", "hitsByTargetType", "totalDamageDealt", "timesWounded", "woundsByBodyPart",
                      "distanceOnFoot", "distanceInVehicle", "totalFuelLitres", "explosivesPlaced", "fpsMin",
                      "timesUnconscious", "timesInCardiacArrest", "timesInComa"]


def event_summary(events):
    return {
        "types": dict(Counter(str(event.get("type")) for event in events)),
        "samples": {str(event.get("type")): plain(event) for event in events},
    }


def statistics_documents(db, session_id):
    return {
        "players": {doc.get("playerUid"): plain(doc) for doc in db.playerMissionStats.find({"missionSessionId": session_id})},
        "mission": plain(db.missionStats.find_one({"missionSessionId": session_id}) or {"vehiclesDestroyed": 0}),
    }


def statistics(db, session_id):
    combat = [event for bucket in db.missionStatsEventsCombat.find({"missionSessionId": session_id}) for event in bucket.get("events") or []]
    lifecycle = [event for bucket in db.missionStatsEventsLifecycle.find({"missionSessionId": session_id}) for event in bucket.get("events") or []]
    sampler = list(db.missionStatsEventsSampler.find({"missionSessionId": session_id}))
    return {
        "combat": event_summary(combat),
        "lifecycle": event_summary(lifecycle),
        "sampler": {doc.get("playerUid"): {key: len(doc.get(key) or []) for key in ("distanceOnFoot", "distanceInVehicle", "fuelLitres")} for doc in sampler},
        "players": {doc.get("playerUid"): plain({key: doc.get(key) for key in PLAYER_STAT_FIELDS})
                    for doc in db.playerMissionStats.find({"missionSessionId": session_id})},
    }


OPERATIONS = {
    "vars": lambda db, args: get_variables(db, args["keys"]),
    "insert-server": lambda db, args: insert_test_server(db, args["uksf"], args.get("modRoot"), args["port"], args["apiPort"], args["headlessClients"], args["name"]),
    "delete-server": lambda db, args: delete_test_server(db, args["id"]),
    "persistence": lambda db, args: persistence(db, args["key"]),
    "persistence-document": lambda db, args: persistence_document(db, args["key"]),
    "mission-session": lambda db, args: mission_session(db, args["sessionId"]),
    "statistics": lambda db, args: statistics(db, args["sessionId"]),
    "statistics-documents": lambda db, args: statistics_documents(db, args["sessionId"]),
    "telemetry-segments": telemetry_segments,
}

if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit(f"usage: db.py <settings file> <operation> [json arguments]; {SETTINGS_HINT}")
    settings, operation, arguments = sys.argv[1], sys.argv[2], json.loads(sys.argv[3] if len(sys.argv) > 3 else "{}")
    if operation == "initialise" and not os.environ.get("LIFECYCLE_DB_NAME"):
        raise SystemExit("refusing to run without the isolated database")
    target = database(settings, operation)
    if operation == "initialise":
        target.client.admin.command("replSetInitiate", {"_id": "lifecycle", "members": [{"_id": 0, "host": f"127.0.0.1:{target.client.address[1]}"}]})
        deadline = time.monotonic() + 30
        while not target.client.admin.command("hello").get("isWritablePrimary"):
            if time.monotonic() >= deadline:
                raise SystemExit("private Mongo did not become primary")
            time.sleep(0.25)
        source = MongoClient(connection_string(settings))["devLocal"]
        if target.list_collection_names():
            raise SystemExit(f"refusing to initialise nonempty database {target.name}")
        variables = list(source.variables.find())
        ranks = list(source.ranks.find())
        units = list(source.units.find())
        for unit in units:
            unit["members"] = []
        playable = next((unit for unit in units if unit.get("branch") == 0 and unit.get("callsign")), None)
        if playable is None:
            raise SystemExit("source has no playable combat unit")
        playable["missionPatchSettings"] = {"keepWhenEmpty": True, "minSlots": 4, "fillerName": "Harness"}
        dev = source.gameServers.find_one({"name": "Dev"})
        if not dev:
            raise SystemExit("source Dev server not found")
        try:
            if variables:
                target.variables.insert_many(variables)
            if ranks:
                target.ranks.insert_many(ranks)
            target.units.insert_many(units)
            dev.update({"processId": None, "processStartedAt": None, "headlessClientProcessIds": []})
            dev["status"] = dict(dev.get("status") or {}, running=False, launching=False, stopPhase=0, players=[])
            target.gameServers.insert_one(dev)
        except Exception:
            target.client.drop_database(target.name)
            raise
        print(json.dumps({"database": target.name}))
    else:
        print(json.dumps(OPERATIONS[operation](target, arguments), default=str))
