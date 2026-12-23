use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::thread::JoinHandle;
use std::time::UNIX_EPOCH;

use super::super::receipt_server::receipt;
use super::{deliver, format, Job, Outcome, Payload};

fn send(base: &str, seg_no: u32) -> Outcome {
    let job = Job { path: PathBuf::from("pool"), run_id: "pool".into(), producer_id: "1".into(), seg_no, modified: UNIX_EPOCH };
    let bytes = format!("segment-{seg_no}").into_bytes();
    let sha = format::hex(&format::sha256(&bytes));
    deliver(base, &job, &Payload { bytes, sha }, None)
}

fn assert_acked(outcome: Outcome, seg_no: u32) {
    let reason = match outcome {
        Outcome::Acked { receipt } => {
            assert!(receipt.ends_with(&format!(",{seg_no}]")), "segment {seg_no} got the receipt {receipt}");
            return;
        }
        Outcome::Auth { status } => format!("http {status}"),
        Outcome::Conflict => "http 409".to_string(),
        Outcome::Unreachable { error } | Outcome::Retry { error } => error,
    };
    panic!("segment {seg_no} was not acknowledged: {reason}");
}

fn answer(stream: &TcpStream) -> String {
    let mut reader = BufReader::new(stream.try_clone().unwrap());
    let mut lines = Vec::new();
    loop {
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        if line.trim().is_empty() {
            break;
        }
        lines.push(line.trim().to_string());
    }
    let header = |name: &str| lines.iter().find_map(|line| line.split_once(": ").filter(|(key, _)| key.eq_ignore_ascii_case(name)).map(|(_, value)| value.to_string())).unwrap();
    let mut body = vec![0; header("Content-Length").parse().unwrap()];
    reader.read_exact(&mut body).unwrap();
    let url = lines[0].split(' ').nth(1).unwrap().to_string();
    let text = receipt(&url, &header("X-Uksf-Sha256"));
    write!(&mut &*stream, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{text}", text.len()).unwrap();
    String::from_utf8(body).unwrap()
}

fn serve(per_connection: &'static [usize]) -> (String, JoinHandle<Vec<Vec<String>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let served = std::thread::spawn(move || {
        per_connection
            .iter()
            .map(|requests| {
                let (stream, _) = listener.accept().unwrap();
                (0..*requests).map(|_| answer(&stream)).collect()
            })
            .collect()
    });
    (base, served)
}

#[test]
fn uploads_to_one_address_share_a_connection() {
    let (base, served) = serve(&[2]);
    assert_acked(send(&base, 1), 1);
    assert_acked(send(&base, 2), 2);
    assert_eq!(served.join().unwrap(), [["segment-1", "segment-2"]]);
}

#[test]
fn an_upload_after_the_server_closed_the_idle_connection_is_sent_once_on_a_new_one() {
    let (base, served) = serve(&[1, 1]);
    assert_acked(send(&base, 1), 1);
    std::thread::sleep(std::time::Duration::from_millis(100));
    assert_acked(send(&base, 2), 2);
    assert_eq!(served.join().unwrap(), [["segment-1"], ["segment-2"]]);
}
