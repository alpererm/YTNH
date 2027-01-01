//! Attached files kept inside the library open from a copy in the app's cache. People edit that copy, so it is
//! never overwritten once it differs from the library's file: the page asks what to do with the changes.
//!
//! A copy stays where it is when its changes go into the library (Word may still have it open). The library's
//! file then has another fingerprint; a small `<fingerprint>.from` note says which folder holds its copy.
use std::{
    fs,
    path::{Path, PathBuf},
};
use yutanohe_library::{digest, Result};

fn valid(hash: &str) -> bool {
    hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

/// The file name of a copy: letters, digits and a few signs of the original name, with the library's extension.
pub fn file_name(name: &str, extension: &str) -> String {
    let stem = name.rsplit_once('.').map(|(b, _)| b).unwrap_or(name);
    let base: String = stem.chars().filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '(' | ')')).take(80).collect();
    let base = if base.trim().is_empty() { "Attachment" } else { base.trim() };
    format!("{base}.{extension}")
}

/// Where the copy of this file is (or will be), inside `root` (one folder per library).
pub fn copy_path(root: &Path, hash: &str, file: &str) -> Result<PathBuf> {
    if !valid(hash) {
        return Err("Invalid attachment".into());
    }
    let home = fs::read_to_string(root.join(format!("{hash}.from"))).ok().map(|s| s.trim().to_string()).filter(|h| valid(h));
    Ok(root.join(home.as_deref().unwrap_or(hash)).join(file))
}

/// The bytes of a copy that differs from the library's file, or None when it is missing or the same.
pub fn edited(path: &Path, hash: &str) -> Result<Option<Vec<u8>>> {
    match fs::read(path) {
        Ok(bytes) if digest(&bytes) == hash => Ok(None),
        Ok(bytes) => Ok(Some(bytes)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

/// Puts the library's file at `path`. A copy that differs is kept beside it as “name (edited).ext”.
/// Returns where that one went.
pub fn write_library_version(path: &Path, bytes: &[u8]) -> Result<Option<PathBuf>> {
    fs::create_dir_all(path.parent().ok_or("Missing folder")?)?;
    let mut kept = None;
    if edited(path, &digest(bytes))?.is_some() {
        let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("Attachment");
        let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("");
        let aside = (1..)
            .map(|n| path.with_file_name(if n == 1 { format!("{stem} (edited).{ext}") } else { format!("{stem} (edited {n}).{ext}") }))
            .find(|p| fs::symlink_metadata(p).is_err())
            .ok_or("No free file name")?;
        fs::rename(path, &aside)?;
        kept = Some(aside);
    }
    if fs::symlink_metadata(path).is_err() {
        fs::write(path, bytes)?;
    }
    Ok(kept)
}

/// The copy of `old` is now the copy of `new`: its changes went into the library.
pub fn now_holds(root: &Path, old: &str, new: &str) -> Result<()> {
    if !valid(old) || !valid(new) {
        return Err("Invalid attachment".into());
    }
    let home = fs::read_to_string(root.join(format!("{old}.from"))).ok().map(|s| s.trim().to_string()).filter(|h| valid(h));
    fs::create_dir_all(root)?;
    fs::write(root.join(format!("{new}.from")), home.as_deref().unwrap_or(old))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_edited_copy_is_never_overwritten() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let (root, first) = (dir.path(), b"first".as_slice());
        let hash = digest(first);
        let path = copy_path(root, &hash, &file_name("Teklif ü: 2026.docx", "docx"))?;
        assert!(path.ends_with("Teklif ü 2026.docx"));
        assert_eq!(write_library_version(&path, first)?, None);
        assert!(edited(&path, &hash)?.is_none());
        // Same length: only the content tells.
        fs::write(&path, b"fIrst")?;
        assert_eq!(edited(&path, &hash)?.as_deref(), Some(b"fIrst".as_slice()));
        let kept = write_library_version(&path, first)?.expect("kept aside");
        assert_eq!(fs::read(&kept)?, b"fIrst");
        assert_eq!(fs::read(&path)?, first);
        fs::write(&path, b"again")?;
        let second = write_library_version(&path, first)?.expect("kept aside too");
        assert_ne!(kept, second);
        assert_eq!(fs::read(&kept)?, b"fIrst");
        Ok(())
    }

    #[test]
    fn a_copy_stays_in_place_when_its_changes_go_into_the_library() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let (root, one, two, three) = (dir.path(), digest(b"1"), digest(b"2"), digest(b"3"));
        let path = copy_path(root, &one, "a.txt")?;
        write_library_version(&path, b"1")?;
        fs::write(&path, b"2")?;
        now_holds(root, &one, &two)?;
        assert_eq!(copy_path(root, &two, "a.txt")?, path);
        assert!(edited(&path, &two)?.is_none());
        // Undo in the library: the copy now differs from the first version, so nothing is overwritten silently.
        assert!(edited(&path, &one)?.is_some());
        fs::write(&path, b"3")?;
        now_holds(root, &two, &three)?;
        assert_eq!(copy_path(root, &three, "a.txt")?, path);
        assert!(copy_path(root, "../x", "a.txt").is_err());
        Ok(())
    }
}
