use std::path::Path;
use std::process::Command;

fn harness_args(function: &str, payload: &str) -> Vec<String> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    let script = format!(
        "const m = require('./dev_harness/lifecycle/lib/launch_args'); process.stdout.write(JSON.stringify(m.{function}({payload})))"
    );
    let output = Command::new("node").arg("-e").arg(script).current_dir(&root).output().expect("node");
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    serde_json::from_slice(&output.stdout).expect("launch argv json")
}

#[test]
fn dev_harness_dedi_launch_supplies_slot_identity() {
    let args = harness_args(
        "dediArgs",
        "{name:'LifecycleTest',port:2412,profiles:'P',apiUrl:'http://127.0.0.1:5510',server:'srv',launch:'abc'}",
    );
    let slot = super::from_args(args.iter().map(String::as_str)).expect("slot unknown");
    assert_eq!(slot.server, "srv");
    assert_eq!(slot.slot, "dedi");
    assert_eq!(slot.launch, "abc");
    assert!(args.iter().any(|arg| arg == "-name=LifecycleTest"));
    assert!(args.iter().all(|arg| arg != "-name=dedi" && arg != "-name=hc-0"));
}

#[test]
fn dev_harness_hc_launch_supplies_slot_identity() {
    let args = harness_args(
        "hcArgs",
        "{name:'Jarvis',port:2412,profiles:'P',apiUrl:'http://127.0.0.1:5510',server:'srv',launch:'abc',index:0}",
    );
    let slot = super::from_args(args.iter().map(String::as_str)).expect("slot unknown");
    assert_eq!(slot.server, "srv");
    assert_eq!(slot.slot, "hc-0");
    assert_eq!(slot.launch, "abc");
    assert!(args.iter().any(|arg| arg == "-name=Jarvis"));
    assert!(args.iter().all(|arg| arg != "-name=hc-0" && arg != "-name=dedi"));
}
