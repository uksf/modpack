#[test]
fn dedi_launch_args_supply_slot_identity() {
    let args = [
        "-port=2412",
        "-profiles=P",
        "-name=LifecycleTest",
        "-apiUrl=http://127.0.0.1:5510",
        "-world=empty",
        "-uksfTelemetryServer=srv",
        "-uksfTelemetrySlot=dedi",
        "-uksfTelemetryLaunch=abc",
    ];
    let slot = super::from_args(args.iter().copied()).expect("slot unknown");
    assert_eq!(slot.server, "srv");
    assert_eq!(slot.slot, "dedi");
    assert_eq!(slot.launch, "abc");
    assert!(args.iter().any(|arg| *arg == "-name=LifecycleTest"));
    assert!(args.iter().all(|arg| *arg != "-name=dedi" && *arg != "-name=hc-0"));
}
