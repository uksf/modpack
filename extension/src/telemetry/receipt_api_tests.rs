use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use super::format;
use super::identity::Slot;
use super::uploader::Uploader;

struct Api {
    child: Child,
    url: String,
    storage: PathBuf,
}

impl Drop for Api {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn temp(name: &str) -> crate::test_dir::TestDir {
    crate::test_dir::TestDir::new(&format!("uksf-receipt-api-{name}"))
}

fn start_api(host_dll: &std::ffi::OsStr) -> Api {
    let root = temp("store");
    let ready = root.join("ready");
    let storage = root.join("objects");
    let child = Command::new("dotnet")
        .arg(host_dll)
        .arg(&ready)
        .arg(&storage)
        .spawn()
        .expect("test API host");
    let deadline = Instant::now() + Duration::from_secs(40);
    while Instant::now() < deadline && fs::read_to_string(&ready).unwrap_or_default().is_empty() {
        std::thread::sleep(Duration::from_millis(50));
    }
    let url = fs::read_to_string(&ready).expect("test API ready").trim().to_string();
    assert!(url.starts_with("http://127.0.0.1:"), "{url}");
    Api { child, url, storage }
}

fn slot(name: &str) -> Slot {
    Slot { server: "srv".into(), slot: name.into(), launch: "launch-a".into() }
}

fn plant(root: &Path, place: &Slot, run: &str, producer: &str, seg: &str, bytes: &[u8], token: bool) -> PathBuf {
    let dir = super::identity::producer_dir(root, place, run, producer);
    fs::create_dir_all(&dir).unwrap();
    let path = dir.join(seg);
    fs::write(&path, bytes).unwrap();
    if token {
        fs::write(dir.join("upload.token"), b"client-token").unwrap();
    }
    path
}

fn structured(status: &str, sha: &str, run: &str, producer: &str, seg: u32) -> String {
    format!("[\"{status}\",\"{sha}\",\"{run}\",\"{producer}\",{seg}]")
}

fn flush_of(root: &Path, place: &Slot, role: &str, base: &str, run: &str, producer: &str, seg: u32, sha: &str) -> (String, String, String) {
    let _runtime = super::runtime_lock();
    let runtime = u64::MAX - 10;
    super::delivery::bind_runtime(runtime, run, producer);
    super::delivery::expect(runtime, super::delivery::SealId { run: run.into(), producer: producer.into(), seg_no: seg, sha: sha.into() });
    let mut uploader = Uploader::new(root.to_path_buf());
    uploader.place(root, place);
    uploader.configure(role, base);
    let path = super::identity::producer_dir(root, place, run, producer).join(format!("{seg:06}.seg.gz"));
    if path.exists() {
        super::upload::drain_fixture::until_settled(&mut uploader, Instant::now(), Duration::from_secs(40), |uploader| {
            (super::delivery::receipt_for(runtime).is_empty() && uploader.last_error().is_empty()).then(|| format!("receipt outcome for {} was not observed", path.display()))
        });
    } else {
        uploader.tick(Instant::now());
    }
    let delivery = super::delivery::receipt_for(runtime);
    let (tx, _writer) = crossbeam_channel::bounded(1);
    super::runtime_test::install(runtime, "sealed", tx);
    let flushed = super::telemetry_flush(crate::raw::Raw("5000".into()));
    super::runtime_test::uninstall();
    (delivery, flushed, uploader.last_error().to_string())
}

fn header(request: &tiny_http::Request, name: &'static str) -> Option<String> {
    request.headers().iter().find(|item| item.field.equiv(name)).map(|item| item.value.as_str().to_string())
}

fn rewrite(mode: &str, body: &str) -> String {
    if mode == "malformed" {
        return "{".to_string();
    }
    let Ok(mut value) = serde_json::from_str::<serde_json::Value>(body) else {
        return body.to_string();
    };
    match mode {
        "whitespace" => format!("\n  {}\n", serde_json::to_string_pretty(&value).unwrap_or_default()),
        "older" => {
            value["segNo"] = serde_json::json!(1);
            value.to_string()
        }
        "wrong-run" => {
            value["run"] = serde_json::json!("other-run");
            value.to_string()
        }
        "wrong-producer" => {
            value["producer"] = serde_json::json!(99);
            value.to_string()
        }
        "wrong-segment" => {
            value["segNo"] = serde_json::json!(9);
            value.to_string()
        }
        "wrong-hash" => {
            value["sha256"] = serde_json::json!("00");
            value.to_string()
        }
        _ => body.to_string(),
    }
}

fn proxy(api: &str, mode: Arc<Mutex<String>>) -> (u16, Arc<AtomicBool>) {
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let port = server.server_addr().to_ip().unwrap().port();
    let stop = Arc::new(AtomicBool::new(false));
    let (stop_flag, api) = (Arc::clone(&stop), api.to_string());
    std::thread::spawn(move || {
        while !stop_flag.load(Ordering::Relaxed) {
            let Ok(Some(mut request)) = server.recv_timeout(Duration::from_millis(200)) else { continue };
            let url = request.url().to_string();
            let sha = header(&request, "X-Uksf-Sha256");
            let auth = header(&request, "Authorization");
            let mut bytes = Vec::new();
            let _ = request.as_reader().read_to_end(&mut bytes);
            let mut call = ureq::put(&format!("{api}{url}")).timeout(Duration::from_secs(30)).set("Content-Type", "application/octet-stream");
            if let Some(value) = &sha {
                call = call.set("X-Uksf-Sha256", value);
            }
            if let Some(value) = &auth {
                call = call.set("Authorization", value);
            }
            let (status, body) = match call.send_bytes(&bytes) {
                Ok(response) => (response.status(), response.into_string().unwrap_or_default()),
                Err(ureq::Error::Status(status, response)) => (status, response.into_string().unwrap_or_default()),
                Err(error) => (599, error.to_string()),
            };
            let body = rewrite(&mode.lock().unwrap_or_else(|poisoned| poisoned.into_inner()), &body);
            let _ = request.respond(tiny_http::Response::from_string(body).with_status_code(status));
        }
    });
    (port, stop)
}

fn success(api: &Api, role: &str, slot_name: &str, run: &str, base: &str, status: &str) {
    let root = temp(role);
    let place = slot(slot_name);
    let bytes = format!("segment-{role}-{run}").into_bytes();
    let path = plant(&root, &place, run, "7", "000001.seg.gz", &bytes, role == "client");
    let sha = format::hex(&format::sha256(&bytes));
    let (delivery, label, _) = flush_of(&root, &place, role, base, run, "7", 1, &sha);
    let expect = structured(status, &sha, run, "7", 1);
    assert!(api.storage.join(&sha).is_file(), "{role} test API did not store {sha}");
    assert!(!path.exists(), "{role} kept a matching spool file");
    assert_eq!(delivery, expect, "{role} delivery");
    assert_eq!(label, expect, "{role} flush");
}

#[test]
#[ignore = "needs the receipt test API: set UKSF_RECEIPT_API_HOST_DLL and run with --ignored"]
fn native_flush_uses_the_test_api_receipt() {
    let host_dll = std::env::var_os("UKSF_RECEIPT_API_HOST_DLL").filter(|path| !path.is_empty()).expect("UKSF_RECEIPT_API_HOST_DLL names the receipt test API host DLL");
    let api = start_api(&host_dll);
    let mode = Arc::new(Mutex::new(String::new()));
    let (port, stop) = proxy(&api.url, Arc::clone(&mode));
    let via = format!("http://127.0.0.1:{port}");

    success(&api, "server", "dedi", "run-server", &api.url, "committed");
    success(&api, "hc", "hc-0", "run-hc", &api.url, "committed");
    success(&api, "client", "client", "run-client", &api.url, "committed");

    *mode.lock().unwrap() = "whitespace".to_string();
    for (role, slot_name, run) in [("server", "dedi", "run-ws-server"), ("hc", "hc-1", "run-ws-hc"), ("client", "client", "run-ws-client")] {
        success(&api, role, slot_name, run, &via, "committed");
    }

    *mode.lock().unwrap() = "whitespace".to_string();
    let root = temp("duplicate");
    let place = slot("dedi");
    let bytes = b"segment-duplicate";
    let path = plant(&root, &place, "run-dup", "7", "000001.seg.gz", bytes, false);
    let sha = format::hex(&format::sha256(bytes));
    let _ = flush_of(&root, &place, "server", &via, "run-dup", "7", 1, &sha);
    let again = plant(&root, &place, "run-dup", "7", "000001.seg.gz", bytes, false);
    let (delivery, label, _) = flush_of(&root, &place, "server", &via, "run-dup", "7", 1, &sha);
    let expect = structured("duplicate", &sha, "run-dup", "7", 1);
    assert!(!again.exists(), "whitespace duplicate kept the spool file");
    assert_eq!(delivery, expect);
    assert_eq!(label, expect);
    let _ = path;

    let failures = ["older", "wrong-run", "wrong-producer", "wrong-segment", "wrong-hash", "malformed"];
    for (index, failure) in failures.iter().enumerate() {
        *mode.lock().unwrap() = (*failure).to_string();
        let root = temp(failure);
        let place = slot("dedi");
        let seg_name = if *failure == "older" { "000002.seg.gz" } else { "000001.seg.gz" };
        let seg_no = if *failure == "older" { 2 } else { 1 };
        let bytes = format!("segment-{failure}").into_bytes();
        let path = plant(&root, &place, &format!("run-{index}"), "7", seg_name, &bytes, false);
        let sha = format::hex(&format::sha256(&bytes));
        let (delivery, label, error) = flush_of(&root, &place, "server", &via, &format!("run-{index}"), "7", seg_no, &sha);
        assert_eq!(error, "receipt mismatch", "{failure} settled with another error");
        assert!(path.exists(), "{failure} deleted the spool file");
        assert_eq!(delivery, "", "{failure} delivery");
        assert_eq!(label, "", "{failure} flush");
    }

    let root = temp("empty");
    let place = slot("hc-2");
    fs::create_dir_all(super::identity::producer_dir(&root, &place, "run-empty", "7")).unwrap();
    let (delivery, label, _) = flush_of(&root, &place, "hc", &api.url, "run-empty", "7", 1, "ab");
    assert_eq!(delivery, "");
    assert_eq!(label, "");
    stop.store(true, Ordering::Relaxed);
}
