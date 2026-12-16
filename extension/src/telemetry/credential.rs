use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

const FILE: &str = "upload.credential";

#[derive(Debug, PartialEq, Eq)]
pub struct Credential {
    pub url: Option<String>,
    pub token: String,
}

pub fn read(dir: &Path) -> io::Result<Credential> {
    match fs::read_to_string(dir.join(FILE)) {
        Ok(text) => parse(&text).ok_or_else(|| io::Error::other("malformed credential")),
        Err(error) if error.kind() == io::ErrorKind::NotFound => read_unbound(dir),
        Err(error) => Err(error),
    }
}

fn read_unbound(dir: &Path) -> io::Result<Credential> {
    let token = fs::read_to_string(dir.join("upload.token"))?;
    if token.is_empty() { return Err(io::Error::other("empty token")); }
    let url = match fs::read_to_string(dir.join("upload.url")) {
        Ok(text) => Some(issuer(&text).ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "invalid legacy upload url"))?),
        Err(error) if error.kind() == io::ErrorKind::NotFound => None,
        Err(error) => return Err(io::Error::new(io::ErrorKind::InvalidData, format!("unreadable legacy upload url: {error}"))),
    };
    Ok(Credential { url, token })
}

fn parse(text: &str) -> Option<Credential> {
    let (url, token) = text.split_once('\n')?;
    let url = issuer(url)?;
    (!token.is_empty() && !token.chars().any(char::is_whitespace)).then(|| Credential { url: Some(url), token: token.to_string() })
}

pub fn issuer(url: &str) -> Option<String> {
    let text = url.trim().trim_end_matches('/');
    if !(text.starts_with("https://") || text.starts_with("http://")) || text.chars().any(|ch| ch.is_whitespace() || ch.is_control() || ch == '"') {
        return None;
    }
    let parsed = ureq::get(text).request_url().ok()?;
    let parsed = parsed.as_url();
    (parsed.query().is_none() && parsed.fragment().is_none() && parsed.username().is_empty() && parsed.password().is_none()).then(|| text.to_string())
}

pub fn publish(dir: &Path, url: &str, token: &str) -> io::Result<()> {
    let wanted = parse(&format!("{url}\n{token}")).ok_or_else(|| io::Error::other("invalid credential"))?;
    super::owner::publication(|| bind(dir, wanted))
}

fn bind(dir: &Path, wanted: Credential) -> io::Result<()> {
    match read(dir) {
        Ok(existing) if existing.token == wanted.token && existing.url == wanted.url => return Ok(()),
        Ok(existing) if existing.token == wanted.token && existing.url.is_none() => {}
        Ok(_) => return Err(io::Error::other("a different credential is already published")),
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(error),
    }
    let content = format!("{}\n{}", wanted.url.unwrap_or_default(), wanted.token);
    let temporary = dir.join("upload.credential.tmp");
    let _ = fs::remove_file(&temporary);
    let mut file = create(&temporary)?;
    let result = file.write_all(content.as_bytes()).and_then(|()| file.sync_all());
    drop(file);
    let result = result.and_then(|()| fs::hard_link(&temporary, dir.join(FILE)));
    let _ = fs::remove_file(temporary);
    result?;
    super::disk::fsync_dir(dir)?;
    super::wake::signal();
    Ok(())
}

#[cfg(test)]
pub fn hold(dir: &Path) {
    while dir.join("hold-token").exists() {
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
}

#[cfg(unix)]
fn create(path: &Path) -> io::Result<File> {
    use std::os::unix::fs::OpenOptionsExt;
    fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(path)
}

#[cfg(windows)]
fn create(path: &Path) -> io::Result<File> {
    use std::os::windows::{ffi::OsStrExt, io::FromRawHandle};
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{GENERIC_WRITE, HLOCAL, LocalFree};
    use windows::Win32::Security::{PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES};
    use windows::Win32::Security::Authorization::{ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1};
    use windows::Win32::Storage::FileSystem::{CreateFileW, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, FILE_SHARE_READ};
    let sddl: Vec<u16> = "D:P(A;;FA;;;OW)\0".encode_utf16().collect();
    let path: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    unsafe {
        let mut descriptor = PSECURITY_DESCRIPTOR::default();
        ConvertStringSecurityDescriptorToSecurityDescriptorW(PCWSTR(sddl.as_ptr()), SDDL_REVISION_1, &mut descriptor, None)
            .map_err(|error| io::Error::other(error.to_string()))?;
        let attributes = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: descriptor.0,
            bInheritHandle: false.into(),
        };
        let handle = CreateFileW(PCWSTR(path.as_ptr()), GENERIC_WRITE.0, FILE_SHARE_READ, Some(&attributes), CREATE_NEW, FILE_ATTRIBUTE_NORMAL, None);
        let _ = LocalFree(HLOCAL(descriptor.0));
        let handle = handle.map_err(|error| io::Error::other(error.to_string()))?;
        Ok(File::from_raw_handle(handle.0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn publishes_one_credential_without_replacing_it() {
        let dir = crate::test_dir::TestDir::new("uksf-credential-test");
        publish(&dir, "https://api-dev.example/", "first").unwrap();
        assert!(publish(&dir, "https://api-dev.example", "second").is_err());
        assert!(publish(&dir, "https://other.example", "first").is_err());
        publish(&dir, "https://api-dev.example", "first").unwrap();
        assert_eq!(read(&dir).unwrap(), Credential { url: Some("https://api-dev.example".into()), token: "first".into() });
        assert_eq!(fs::read_to_string(dir.join(FILE)).unwrap(), "https://api-dev.example\nfirst");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(dir.join(FILE)).unwrap().permissions().mode() & 0o777, 0o600);
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refuses_a_credential_without_an_http_issuer() {
        let dir = crate::test_dir::TestDir::new("uksf-credential-url-test");
        for url in ["", "file:///etc", "https://", "ftp://api.example"] {
            assert!(publish(&dir, url, "token").is_err(), "{url}");
        }
        assert!(!dir.join(FILE).exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn reads_a_token_written_before_credentials_had_an_issuer() {
        let dir = crate::test_dir::TestDir::new("uksf-credential-unbound-test");
        fs::write(dir.join("upload.token"), "old").unwrap();
        assert_eq!(read(&dir).unwrap(), Credential { url: None, token: "old".into() });
        assert!(publish(&dir, "https://api.example", "new").is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
