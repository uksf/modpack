use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

pub fn read(dir: &Path) -> io::Result<String> {
    let token = fs::read_to_string(dir.join("upload.token"))?;
    if token.is_empty() { return Err(io::Error::other("empty token")); }
    Ok(token)
}

pub fn write(dir: &Path, token: &str) -> io::Result<()> {
    if token.is_empty() { return Err(io::Error::other("empty token")); }
    let path = dir.join("upload.token");
    let temporary = dir.join("upload.token.tmp");
    let _ = fs::remove_file(&temporary);
    let mut file = create(&temporary)?;
    let result = file.write_all(token.as_bytes()).and_then(|()| file.sync_all());
    drop(file);
    let result = result.and_then(|()| fs::hard_link(&temporary, &path));
    let _ = fs::remove_file(temporary);
    result?;
    super::disk::fsync_dir(dir)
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
    fn persists_a_token_without_replacing_an_existing_one() {
        let dir = crate::test_dir::TestDir::new("uksf-token-test");
        write(&dir, "first").unwrap();
        assert!(write(&dir, "second").is_err());
        assert_eq!(read(&dir).unwrap(), "first");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(dir.join("upload.token")).unwrap().permissions().mode() & 0o777, 0o600);
        }
        fs::remove_dir_all(dir).unwrap();
    }
}
